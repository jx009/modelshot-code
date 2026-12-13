"""Optional private ASR node. Single worker, pre-provisioned local weights only."""
import asyncio
import hmac
import json
import os
from pathlib import Path
import subprocess
import threading

import numpy as np
from faster_whisper import WhisperModel

KEY = os.environ["SPEECH_REVIEW_KEY"].encode()
MODEL = Path(os.environ["SPEECH_REVIEW_MODEL"]).resolve(strict=True)
if len(KEY) < 32 or not MODEL.is_dir():
    raise RuntimeError("Private service key and local model directory required")
engine = WhisperModel(str(MODEL), device="cpu", compute_type="int8", cpu_threads=1,
                      num_workers=1, local_files_only=True)
slot = threading.Lock()


def recognize(mp3, language):
    if not slot.acquire(blocking=False):
        return None
    try:
        raw = subprocess.run([
            "ffmpeg", "-nostdin", "-threads", "1", "-v", "error", "-xerror",
            "-protocol_whitelist", "pipe", "-f", "mp3", "-i", "pipe:0", "-t", "121",
            "-ac", "1", "-ar", "16000", "-f", "f32le", "pipe:1",
        ], input=mp3, capture_output=True, check=True, timeout=15).stdout
        audio = np.frombuffer(raw, dtype="<f4").copy()
        if not 0 < audio.size < 121 * 16000 or not np.isfinite(audio).all():
            raise ValueError("Invalid audio")
        segments, _ = engine.transcribe(audio, language=language, beam_size=1,
                                        condition_on_previous_text=False, word_timestamps=True)
        words = []
        for segment in segments:
            for word in segment.words or []:
                if len(words) >= 600:
                    raise ValueError("Transcript too large")
                words.append([word.word[:80], round(word.start, 3), round(word.end, 3)])
        return json.dumps({"words": words}, ensure_ascii=False, allow_nan=False).encode()
    finally:
        slot.release()


async def app(scope, receive, send):
    if scope["type"] != "http":
        return

    async def respond(status, body=b"{}"):
        await send({"type": "http.response.start", "status": status,
                    "headers": [(b"cache-control", b"no-store"), (b"content-type", b"application/json")]})
        await send({"type": "http.response.body", "body": body})

    headers = dict(scope["headers"])
    if not hmac.compare_digest(headers.get(b"authorization", b""), b"Bearer " + KEY):
        return await respond(401)
    if scope["method"] == "GET" and scope["path"] == "/ready":
        return await respond(200, json.dumps({"engine": "faster-whisper", "busy": slot.locked(), "marks": "word"}).encode())
    if scope["method"] != "POST" or scope["path"] != "/review":
        return await respond(404)
    language = {b"zh": "zh", b"en": "en"}.get(headers.get(b"x-language"))
    body = bytearray()
    while True:
        event = await receive()
        if event["type"] == "http.disconnect":
            return
        body.extend(event.get("body", b""))
        if len(body) > 8388608:
            return await respond(413)
        if not event.get("more_body"):
            break
    try:
        result = await asyncio.to_thread(recognize, bytes(body), language)
        return await respond(429) if result is None else await respond(200, result)
    except (ValueError, OSError, RuntimeError, subprocess.SubprocessError):
        return await respond(422)
