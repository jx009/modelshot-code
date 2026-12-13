"""Standalone speech service. Run one ASGI worker on a separate inference host."""
import asyncio
import hmac
import json
import os
import re
from pathlib import Path
import subprocess
import threading

import numpy as np
import sherpa_onnx as sherpa

ROOT = Path(os.environ["KOKORO_DIR"])
KEY = os.environ["SPEECH_SERVICE_KEY"].encode()
SPEAKERS = json.loads(os.environ["KOKORO_SPEAKERS"])
if len(KEY) < 32 or not isinstance(SPEAKERS, dict) or not SPEAKERS:
    raise RuntimeError("Configure service authorization and speaker allowlist")


def files(names):
    return ",".join(str(ROOT / file) for file in names if (ROOT / file).is_file())


def load_model():
    kokoro = sherpa.OfflineTtsKokoroModelConfig(
        model=str(ROOT / "model.onnx"), tokens=str(ROOT / "tokens.txt"),
        voices=str(ROOT / "voices.bin"),
        lexicon=files(["lexicon-us-en.txt", "lexicon-zh.txt"]),
        data_dir=str(ROOT / "espeak-ng-data"),
    )
    config = sherpa.OfflineTtsConfig(
        model=sherpa.OfflineTtsModelConfig(kokoro=kokoro, provider="cpu", num_threads=1),
        rule_fsts=files(["date-zh.fst", "number-zh.fst"]), max_num_sentences=1,
    )
    if not config.validate():
        raise RuntimeError("Kokoro model configuration failed validation")
    engine = sherpa.OfflineTts(config)
    if any(type(i) is not int or not 0 <= i < engine.num_speakers for i in SPEAKERS.values()):
        raise RuntimeError("Invalid speaker index")
    return engine


engine = load_model()
gate = threading.Lock()


def synthesize(text, sid, speed):
    # Lock in the worker, not the request: a disconnect does not cancel ONNX.
    if not gate.acquire(blocking=False):
        return None
    try:
        settings = sherpa.GenerationConfig()
        settings.sid = sid
        settings.speed = speed
        # One authorized request, one encoder pass. Each sentence is required
        # to produce audible samples before the service returns any result.
        groups = []
        start = 0
        for match in re.finditer(r"[。！？!?；;]+[”’）]*|(?<!\d)\.(?=\s|$)|\n+", text):
            if len(groups) >= 23:
                break
            end = match.end()
            if any(ch.isalnum() for ch in text[start:end]) and any(ch.isalnum() for ch in text[end:]):
                groups.append((text[start:end], end))
                start = end
        groups.append((text[start:], len(text)))
        parts, marks = [], []
        total, sample_rate = 0, 0
        for sentence, end in groups:
            audio = engine.generate(sentence.strip(), settings)
            if sample_rate and sample_rate != audio.sample_rate:
                raise ValueError("Inconsistent speech sample rate")
            sample_rate = audio.sample_rate
            chunk = np.asarray(audio.samples, dtype="<f4")
            total += chunk.size
            if (not chunk.size or total > sample_rate * 120 or
                    not np.isfinite(chunk).all() or np.max(np.abs(chunk)) < .002):
                raise ValueError("No usable speech")
            parts.append(chunk)
            marks.append([end, round(1000 * total / sample_rate)])
        samples = np.concatenate(parts)
        mp3 = subprocess.run([
            "ffmpeg", "-nostdin", "-v", "error", "-f", "f32le", "-ar", str(audio.sample_rate),
            "-ac", "1", "-i", "pipe:0", "-codec:a", "libmp3lame", "-b:a", "96k", "-f", "mp3", "pipe:1",
        ], input=samples.tobytes(), capture_output=True, check=True, timeout=20).stdout
        return mp3, marks
    finally:
        gate.release()


async def app(scope, receive, send):
    if scope["type"] != "http":
        return

    async def reply(status, body=b"", marks=None):
        headers = [(b"cache-control", b"no-store")]
        if status == 200 and marks is None:
            headers.append((b"content-type", b"application/json"))
        if status == 200 and marks is not None:
            headers.append((b"content-type", b"audio/mpeg"))
            headers.append((b"x-speech-marks", json.dumps(marks, separators=(",", ":")).encode("ascii")))
        await send({"type": "http.response.start", "status": status, "headers": headers})
        await send({"type": "http.response.body", "body": body})

    if not hmac.compare_digest(dict(scope["headers"]).get(b"authorization", b""), b"Bearer " + KEY):
        return await reply(401)
    if scope["method"] == "GET" and scope["path"] == "/ready":
        return await reply(200, json.dumps({"engine": "kokoro", "format": "mp3", "busy": gate.locked(),
                                            "marks": "sentence", "voices": list(SPEAKERS)}).encode())
    if scope["method"] != "POST" or scope["path"] != "/v1/audio/speech":
        return await reply(404)
    body = bytearray()
    while True:
        event = await receive()
        if event["type"] == "http.disconnect":
            return
        body.extend(event.get("body", b""))
        if len(body) > 8192:
            return await reply(413)
        if not event.get("more_body"):
            break
    try:
        data = json.loads(body)
        if data["model"] != "kokoro" or data["response_format"] != "mp3":
            return await reply(422)
        text, speed = data["input"], float(data.get("speed", 1))
        sid = SPEAKERS[data["voice"]]
        if not isinstance(text, str) or not 0 < len(text.strip()) <= 400 or not .75 <= speed <= 1.25:
            return await reply(422)
    except (KeyError, TypeError, ValueError, AttributeError, OverflowError):
        return await reply(422)
    try:
        result = await asyncio.to_thread(synthesize, text.strip(), sid, speed)
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError):
        return await reply(502)
    if result is None:
        return await reply(429)
    mp3, marks = result
    return await reply(200, mp3, marks) if mp3 else await reply(502)
