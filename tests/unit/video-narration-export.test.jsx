// @vitest-environment jsdom
import { Blob } from "node:buffer";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import NarrationExport from "../../src/components/animation/NarrationExport";
import { voiceWave } from "../../src/components/animation/record-voice.js";
import { mixPlan, publicTrack } from "../../src/lib/video/audio-plan.js";
import { downloadBlob } from "../../src/lib/video/export.js";
import { narrationWave } from "../../src/lib/video/narration-export.js";

vi.mock("../../src/lib/video/export.js", () => ({ downloadBlob: vi.fn() }));

const rate = 24000;
const src = id => "data:audio/mpeg;base64," + btoa(String.fromCharCode(id));
const voice = { kind: "voice", volume: 1, start: 0, duration: 1, src: src(1) };
const decode = vi.fn();
function buffer(channels, length, sampleRate = rate) {
  const data = Array.from({ length: channels }, () => new Float32Array(length));
  return { numberOfChannels: channels, length, sampleRate, duration: length / sampleRate, getChannelData: i => data[i] };
}
function audio(value, seconds = 1) {
  const result = buffer(1, Math.round(rate * seconds));
  result.getChannelData(0).fill(value);
  return result;
}
async function readWave(blob, seconds, sampleRate = rate) {
  expect(blob.type).toBe("audio/wav");
  const view = new DataView(await blob.arrayBuffer());
  expect(view.byteLength).toBe(44 + Math.round(seconds * sampleRate) * 2);
  expect(view.getUint32(0)).toBe(0x52494646);
  expect(view.getUint32(4, true)).toBe(view.byteLength - 8);
  expect(view.getUint32(8)).toBe(0x57415645);
  expect(view.getUint16(20, true)).toBe(1);
  expect(view.getUint16(22, true)).toBe(1);
  expect(view.getUint32(24, true)).toBe(sampleRate);
  expect(view.getUint16(34, true)).toBe(16);
  expect(view.getUint32(40, true)).toBe(view.byteLength - 44);
  return seconds => view.getInt16(44 + 2 * Math.round(seconds * sampleRate), true) / 32767;
}

beforeEach(() => {
  vi.stubGlobal("Blob", Blob);
  vi.stubGlobal("fetch", vi.fn());
  decode.mockReset().mockImplementation(async bytes => audio(new Uint8Array(bytes)[0] === 1 ? .5 : -.5));
  vi.stubGlobal("OfflineAudioContext", class {
    decodeAudioData = decode;
    createBuffer = buffer;
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("exports only the saved takes in film order, including leading, internal and trailing silence", async () => {
  const scenes = [
    { index: 1, start: 0, duration: 2, voiceId: 1, voiceOffset: .25, voiceDuration: 1, voiceGain: .5 },
    { index: 2, start: 2, duration: 1 },
    { index: 3, start: 3, duration: 2, voiceId: 2, voiceOffset: .5, voiceDuration: 1 },
  ];
  const tracks = mixPlan({ voiceVolume: .5 }, scenes, [], 5).map(t => ({ ...publicTrack(t), src: src(t.asset) })).reverse();
  for (const kind of ["music", "effects", "score"]) tracks.push({ ...voice, kind, src: "unused" });
  tracks.push({ ...voice, volume: 0, src: "muted" });
  const onProgress = vi.fn();
  const sample = await readWave(await narrationWave(tracks, 5, { onProgress }), 5);
  expect(sample(0)).toBe(0);
  expect(sample(.25)).toBeCloseTo(.125, 4);
  expect(sample(1.25)).toBe(0);
  expect(sample(2.5)).toBe(0);
  for (const time of [3.5, 4 - 1 / rate, 4, 4.49]) expect(sample(time)).toBeCloseTo(-.25, 4);
  expect(sample(4.5)).toBe(0);
  expect(sample(5 - 1 / rate)).toBe(0);
  expect(decode).toHaveBeenCalledTimes(2);
  expect(onProgress).toHaveBeenLastCalledWith(100);
  expect(fetch).not.toHaveBeenCalled();
});

it("uses the trimmed whole-film recording even without subtitles, with both channels and fades", async () => {
  const full = buffer(2, rate * 2);
  full.getChannelData(1).fill(1, rate / 2, rate * 1.5);
  decode.mockResolvedValue(full);
  const plan = { speechAsset: 2, speechStart: .25, speechSourceOffset: .5, speechDuration: 1,
    speechFade: { fadeIn: .25, fadeOut: .25 } };
  const tracks = mixPlan(plan, [], [], 2).map(t => ({ ...publicTrack(t), src: src(t.asset) }));
  const sample = await readWave(await narrationWave(tracks, 2), 2);
  expect(sample(.25)).toBe(0);
  expect(sample(.375)).toBeCloseTo(.25, 4);
  expect(sample(.75)).toBeCloseTo(.5, 4);
  expect(sample(1.125)).toBeCloseTo(.25, 4);
  expect(sample(1.25)).toBe(0);
});

it("fits contiguous slices at saved tempo without raising pitch or reading past the source trim", async () => {
  const source = audio(0, 1.75);
  const values = source.getChannelData(0);
  for (let i = rate / 4; i < rate * 1.5; i++) values[i] = .5 * Math.sin(2 * Math.PI * 200 * i / rate);
  decode.mockResolvedValue(source);
  const first = { ...voice, tempo: 1.25, duration: .5, offset: .25 };
  const sample = await readWave(await narrationWave([first, { ...first, start: .5, offset: .875 }], 1), 1);
  let rises = 0;
  for (let i = 1; i < rate; i++) if (sample(i / rate) > 0 && sample((i - 1) / rate) <= 0) rises++;
  expect(Math.abs(rises - 200)).toBeLessThan(3);
  expect(decode).toHaveBeenCalledTimes(1);
});

it("keeps distinct offsets and saved take levels after shots have been merged", async () => {
  const source = audio(.5);
  source.getChannelData(0).fill(-.5, rate / 2);
  decode.mockResolvedValue(source);
  const shot = { index: 1, start: 0, duration: 2, voiceId: 1, voiceOffset: .25, takes: [
    { asset: 1, start: 0, duration: .5, offset: .5, gain: .5, tempo: 1 },
    { asset: 1, start: 1, duration: .5, offset: 0, gain: 1, tempo: 1 },
  ] };
  const tracks = mixPlan({}, [shot], [], 2).map(t => ({ ...publicTrack(t), src: src(t.asset) }));
  const sample = await readWave(await narrationWave(tracks, 2), 2);
  expect(sample(.25)).toBeCloseTo(-.25, 4);
  expect(sample(1)).toBe(0);
  expect(sample(1.25)).toBeCloseTo(.5, 4);
  expect(decode).toHaveBeenCalledTimes(1);
});

it("rejects a missing, truncated or all-silent stem instead of downloading a partial file", async () => {
  await expect(narrationWave([{ ...voice, kind: "music" }], 1)).rejects.toThrow();
  await expect(narrationWave([voice, { ...voice, start: 1, src: "/api/assets/gone" }], 2)).rejects.toThrow();
  await expect(narrationWave([{ ...voice, duration: 2 }], 2)).rejects.toThrow();
  decode.mockResolvedValue(audio(0));
  await expect(narrationWave([voice], 1)).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

it("downloads once on a double click, with no cloud render, model or billing request", async () => {
  let finish;
  decode.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  render(<NarrationExport tracks={[voice]} duration={1} name="草原" zh/>);
  const button = screen.getByRole("button", { name: "仅导出旁白 WAV" });
  fireEvent.click(button);
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  await act(async () => finish(audio(.5)));
  expect(button.disabled).toBe(false);
  expect(downloadBlob).toHaveBeenCalledTimes(1);
  expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "草原-旁白.wav");
  expect(decode).toHaveBeenCalledTimes(1);
  expect(fetch).not.toHaveBeenCalled();
});

it("drops a pending download when the saved version changes", async () => {
  let finish;
  decode.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const view = render(<NarrationExport key="old" tracks={[voice]} duration={1} zh/>);
  fireEvent.click(screen.getByRole("button"));
  view.rerender(<NarrationExport key="new" tracks={[voice]} duration={1} zh/>);
  await act(async () => finish(audio(.25)));
  expect(downloadBlob).not.toHaveBeenCalled();
  expect(screen.getByRole("button").disabled).toBe(false);
});

it("explains a muted track, hides for silent films, and allows retry after a decode error", async () => {
  const item = tracks => <NarrationExport tracks={tracks} duration={1} zh/>;
  const view = render(item([{ ...voice, kind: "score" }]));
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(item([{ ...voice, volume: 0 }]));
  expect(screen.getByRole("button").disabled).toBe(true);
  expect(screen.getByText(/旁白已静音/)).toBeTruthy();
  view.rerender(item([{ ...voice, shot: 7 }]));
  decode.mockRejectedValueOnce(new Error("Bad recording"));
  await act(async () => fireEvent.click(screen.getByRole("button")));
  expect(screen.getByRole("alert").textContent).toMatch(/第 7 镜.*重试/);
  expect(downloadBlob).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(screen.getByRole("button")));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(downloadBlob).toHaveBeenCalledTimes(1);
});

it("retains the existing 16 kHz voice enrollment WAV format when sharing the encoder", async () => {
  const take = buffer(2, 16000 * 10, 16000);
  take.getChannelData(0).fill(.5);
  decode.mockResolvedValue(take);
  const sample = await readWave(await voiceWave(new Blob(["mock"])), 10, 16000);
  expect(sample(0)).toBeCloseTo(.25, 4);
  expect(sample(9.99)).toBeCloseTo(.25, 4);
});
