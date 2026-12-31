import {fillWork,fillableShots} from "../../src/lib/video/production-revision.js";
import {arrangementConflict,arrangementRows,planProblem} from "../../src/lib/video/shot-plan.js";
import {mixGain,mixPlan} from "../../src/lib/video/audio-plan.js";
import { describe, expect, it, vi } from "vitest";
import { directorCatalog, directorHistory, directorInputSchema, directorRequest, directorResultSchema, resolveProposal } from "../../src/lib/video/director.js";
import { collectAnimationStream } from "../../src/lib/domain/studio/animation-stream.js";
import { animationChannelReady, animationCharge } from "../../src/lib/studio/animation-channels.js";
import { sceneRequest, waveform } from "../../src/lib/video/animation-media.js";
import { checkSvg, checkScene } from "../../src/lib/domain/studio/animation-checks.js";
import { cleanScore, renderScore, scoreBytes } from "../../src/lib/video/animation-score.js";
import { directBrief, captionMode, plannedShots, soundDefaults, soundFlags, applySound, deliveryBrief, narrationFits, captionChunks, shotCaptions, subtitleFile } from "../../src/lib/video/animation-director.js";
import { nativeNarration, narrationChannel, audioRequest } from "../../src/lib/domain/studio/animation-voice.js";
import { productionProgress, STALL_THRESHOLD, projectScore, applyToolCalls, checkProject, MANIFEST, reuseSceneImage, nextUsage, publicUsage, settledAnimationStep, researchSources, reviewSamples, scenePath, timeline, validatedPlan } from "../../src/lib/domain/studio/animation-project.js";
import { animationStudy } from "../../src/components/animation/animation-study.js";
import { animationStyles } from "../../src/lib/video/animation-styles.js";
import { ANIMATION_RATIOS, previewDocument, sceneDocument, standaloneDocument } from "../../src/lib/domain/studio/animation-templates.js";

const video = { provider: "camera", duration: 5, ratio: "16:9", media: [] };
const model = { id: "camera", label: "Camera", cost: 20, durations: [5], ratios: ["16:9"], inputMode: "both" };
const proposal = { provider: "camera", ratio: "16:9", duration: 5, prompt: "A close-up of a blue jacket" };

describe("video director", () => {
  it("preserves the current request, edited proposal and question context within eight messages", () => {
    const input = "慢".repeat(4000);
    const messages = [{ role: "assistant", text: "蓝色外套", proposal }, ...Array.from({ length: 10 }, () => ({ role: "user", text: "…" })),
      { role: "assistant", text: "选择镜头", questions: [{ question: "方向？", options: ["左", "右"] }] }];
    const data = directorInputSchema.parse(directorRequest({ messages, video }, input));
    const history = directorHistory(data.messages);
    expect(history).toHaveLength(8);
    expect(history[0].text).toContain(proposal.prompt);
    expect(history.at(-2).text).toContain("方向？");
    expect(history.at(-1)).toEqual({ role: "user", text: input });
  });
  it("sends the first prompt and preserves reference roles without upload proofs", () => {
    const media = [{ id: "asset", type: "image", role: "first_frame", proof: "private" }];
    const data = directorRequest({ video: { ...video, media }, messages: [] }, "新品宣传");
    expect(data.messages).toEqual([{ role: "user", text: "新品宣传" }]);
    expect(data.assetId).toBe("asset");
    expect(data.video.media[0]).not.toHaveProperty("proof");
    expect(directorResultSchema.safeParse({ kind: "proposal", text: "ok" }).success).toBe(false);
    expect(directorResultSchema.safeParse({ kind: "ask", text: "ok" }).success).toBe(false);
  });
  it("lists internal providers with no availability flag and excludes disabled rows", () => {
    const caps = { videoModels: [model, { ...model, id: "disabled", available: false }] };
    expect(directorCatalog(caps, video).map(item => item.id)).toEqual([model.id]);
  });
  it("falls back from invented models and permits a required first frame", () => {
    const caps = { tools: [{ id: "video", available: true }], videoModels: [{ ...model, available: true }, { ...model, id: "image", inputMode: "image", available: true }] };
    const suggest = provider => resolveProposal(caps, video, { kind: "proposal", proposal: { ...proposal, provider } }).proposal;
    expect(suggest("unknown").provider).toBe("camera");
    expect(suggest("image")).toMatchObject({ provider: "image", firstFrame: true });
  });
});

const html = { kind: "html", promptDuration: 4 };
const script = { style: "ink", scenes: [1, 2].map(i => ({ title: `Scene ${i}`, description: "Reveal the title", duration: 2 })) };
const shot = { html: '<h1 id="hero">Hello</h1>', css: "#hero{color:navy}", tracks: [{ target: "#hero", start: 0, duration: 1, from: { opacity: 0 }, to: { opacity: 1 } }] };
const call = (name, args = {}) => ({ id: name, function: { name, arguments: JSON.stringify(args) } });
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle r="10"><animate attributeName="r" from="1" to="10" dur="1s"/></circle></svg>';

describe("automatic sound design", () => {
  const cue = { sound: "bell", start: .25, duration: 1, note: 67, gain: .5 };
  const scored = { ...html, autoSound: true };
  it("renders a repeatable time-aligned PCM master, with no track for silence", () => {
    const score = cleanScore([cue, { ...cue, sound: "air" }], 2);
    const pcm = renderScore(score, 2);
    expect(pcm.byteLength).toBe(scoreBytes(2));
    expect(Buffer.from(pcm.subarray(0, 4)).toString()).toBe("RIFF");
    expect(new DataView(pcm.buffer).getUint32(24, true)).toBe(24000);
    expect(pcm.subarray(44, 44 + 12000).some(Boolean)).toBe(false);
    expect(pcm.subarray(12044).some(Boolean)).toBe(true);
    expect(Buffer.from(renderScore(score, 2)).equals(pcm)).toBe(true);
    expect(renderScore([], 2)).toBeNull();
  });
  it("bounds sound work, rejects external sources and clips tails to the shot", () => {
    expect(() => cleanScore(Array(65).fill(cue), 2)).toThrow();
    expect(() => cleanScore(Array(9).fill(cue), 2)).toThrow();
    expect(() => cleanScore([{ ...cue, sound: "https://example.com/file.mp3" }], 2)).toThrow();
    expect(() => cleanScore([{ ...cue, start: -1 }], 2)).toThrow();
    const [event] = cleanScore([{ ...cue, start: 1.75, gain: 99, src: "other" }], 2);
    expect(event).toMatchObject({ duration: .25, gain: 1 });
    expect(event).not.toHaveProperty("src");
  });
  it("stores music in its shot, ducks under speech and protects untargeted shots", () => {
    const plan = structuredClone(script);
    plan.scenes[1].voiceId = "existing";
    const files = new Map([[MANIFEST, JSON.stringify(plan)]]);
    const write = { ...shot, index: 2, score: [cue] };
    const result = applyToolCalls(scored, { tool_calls: [call("write_scene", write)] }, files);
    const saved = new Map([...files, ...result.changes]);
    expect(projectScore(saved, 4)).toMatchObject([{ start: 2.25, gain: .19 }]);
    const change = { tool_calls: [call("write_score", { index: 2, score: [] })] };
    expect(applyToolCalls(scored, change, saved, false, true, 1).changes.size).toBe(0);
    const muted = applyToolCalls(scored, change, saved, false, true, 2);
    expect(JSON.parse(muted.changes.get(scenePath(2)))).toEqual({ ...shot, score: [] });
    const silent = applyToolCalls(html, { tool_calls: [call("write_scene", write)] }, files);
    expect(projectScore(new Map([...files, ...silent.changes]), 4)).toEqual([]);
  });
  it("keeps scored SVG downloads pure and shortens the sound when retimed", () => {
    const session = { kind: "svg", promptDuration: 2, autoSound: true };
    const out = applyToolCalls(session, { tool_calls: [call("write_svg", { content: svg, score: [cue] }), call("set_duration", { duration: 1 })] }, new Map());
    expect(out.changes.get("animation.svg")).toBe(svg);
    expect(projectScore(out.changes, 1)).toMatchObject([{ duration: .75 }]);
    const retime = duration => applyToolCalls(session, {tool_calls:[call("set_duration", {duration})]}, out.changes);
    expect(retime(120).duration).toBe(120);
    expect(retime(121).problem).toBe("Invalid duration");
    expect(nextUsage({}, { autoSound: true, voicePending: true }, 2)).toMatchObject({ autoSound: true });
    expect(nextUsage({}, { voicePending: true }, 2)).not.toHaveProperty("voicePending");
  });
  it("only uses an opted-in channel for speech and checks the actual media before accepting it", async () => {
    const channel = { animationAudioVoice: "sample" }, scene = { duration: 2, narration: "Hello" };
    const usage = { inputTokens: 12, outputTokens: 21, cachedInputTokens: 0 };
    const model = vi.fn(async () => ({ usage, message: { audio: { data: "SUQz" } } }));
    const inspect = vi.fn(async () => ({ type: "audio", contentType: "audio/mpeg", duration: 1 }));
    await expect(nativeNarration({}, scene, model, 500, inspect)).rejects.toThrow();
    expect(model).not.toHaveBeenCalled();
    const clip = await nativeNarration(channel, scene, model, 500, inspect);
    expect(clip.tokens).toEqual(usage);
    expect(model).toHaveBeenCalledWith(channel, [expect.anything(), { role: "user", content: "Hello" }], null, 500, "sample");
    expect(inspect).toHaveBeenCalledWith(Buffer.from("ID3"), "mp3", {speech:true});
    inspect.mockResolvedValueOnce({ type: "audio", contentType: "audio/mpeg", duration: 3 });
    await expect(nativeNarration(channel, scene, model, 500, inspect)).rejects.toThrow();
    model.mockResolvedValueOnce({ usage, message: { content: "No audio" } });
    await expect(nativeNarration(channel, scene, model, 500, inspect)).rejects.toThrow();
  });
});

describe("animation files and approval", () => {
  it("requires script approval before granting scene writes", () => {
    const files = new Map([[MANIFEST, '{"scenes":[]}']]);
    const result = applyToolCalls(html, { tool_calls: [call("confirm_script", script), call("write_scene", { index: 1, ...shot })] }, files);
    expect(result.status).toBe("waiting_input");
    expect(result.question.plan).toEqual(script);
    expect(result.changes.size).toBe(0);
    expect(() => validatedPlan(script, 5)).toThrow();
    expect(() => checkProject(html, files)).toThrow();
  });
  it("refuses incomplete timelines and only writes selected scenes", () => {
    const files = new Map([[MANIFEST, JSON.stringify(script)], [scenePath(1), JSON.stringify(shot)]]);
    const run = index => applyToolCalls(html, { tool_calls: [call("write_scene", { index, ...shot }), call("complete")] }, files, false, false, 2);
    expect(run(1).changes.size).toBe(0);
    expect(run(1).status).toBe("running");
    const done = run(2);
    expect(done.status).toBe("completed");
    expect([...done.changes.keys()]).toEqual([scenePath(2)]);
    expect(timeline(files).map(s => [s.start, s.ready])).toEqual([[0, true], [2, false]]);
  });
  it("resolves a saved image by scene number without copying the voice or accepting an ID", () => {
    const plan = structuredClone(script);
    Object.assign(plan.scenes[0], { imageId: "photo", voiceId: "audio" });
    const files = new Map([[MANIFEST, JSON.stringify(plan)], [scenePath(1), JSON.stringify(shot)], [scenePath(2), JSON.stringify(shot)]]);
    const scenes = timeline(files);
    expect(sceneRequest("@分镜2 @素材1 放大标题", scenes)).toEqual({ scene: 2, imageFrom: 1, text: "放大标题" });
    expect(sceneRequest("@image1 Enlarge", scenes, 2)).toEqual({ scene: 2, imageFrom: 1, text: "Enlarge" });
    expect(sceneRequest("@素材1 放大", scenes)).toBeNull();
    expect(sceneRequest("@scene2 @image2 Change", scenes)).toBeNull();
    expect(sceneRequest("@scene2 @image1 @scene1 Change", scenes)).toBeNull();
    expect(() => reuseSceneImage(files, 2, 3)).toThrow();
    reuseSceneImage(files, 2, 1);
    expect(timeline(files)[1].imageId).toBe("photo");
    expect(timeline(files)[1].voiceId).toBeUndefined();
    expect(plan.scenes[1].imageId).toBeUndefined();
  });
  it("returns local icon paths without writing a scene or accepting arbitrary artwork", () => {
    const files = new Map([[MANIFEST, JSON.stringify(script)]]);
    const result = applyToolCalls(html, { tool_calls: [call("search_icon", { query: "chart" })] }, files);
    const item = JSON.parse(result.results[0].content).items[0];
    expect(item.name).toBe("chart");
    expect(result.changes.size).toBe(0);
    expect(() => checkScene({ ...shot, html: `<svg viewBox="0 0 24 24"><path id="hero" d="${item.d}" fill="none" stroke="black"/></svg>` }, 2)).not.toThrow();
  });
  it("rejects external resources, invalid timing and missing track targets", () => {
    expect(() => checkScene({ ...shot, css: "div{background:url(https://example.org/image.png)}" }, 2)).toThrow();
    expect(() => checkScene({ ...shot, html: "<p>Missing</p>" }, 2)).toThrow();
    expect(() => checkScene(shot, 0.5)).toThrow();
    expect(() => checkScene(shot, 2)).not.toThrow();
  });
  it("checks standalone SVG and refuses false completion after an invalid edit", () => {
    expect(() => checkSvg(svg)).not.toThrow();
    expect(() => checkSvg(svg.replace('r="10"', 'onclick="play()"'))).toThrow();
    expect(() => checkSvg(svg.replace('attributeName="r"', 'attributeName="href"'))).toThrow();
    const result = applyToolCalls({ kind: "svg" }, { tool_calls: [call("write_svg", { content: "<svg/>" }), call("complete")] }, new Map([["animation.svg", svg]]), false, true);
    expect(result.status).toBe("running");
    expect(result.changes.size).toBe(0);
  });
  it("keeps untrusted scene text inside data and wraps playback in an isolated document", () => {
    const content = sceneDocument([{ ...shot, title: "</script><iframe>", start: 0, duration: 2 }], 1280, 720, 2);
    expect(content).not.toContain("</script><iframe>");
    const preview = previewDocument("html", content);
    expect(preview).toContain("connect-src 'none'");
    const download = standaloneDocument(preview, 1280, 720);
    expect(download).toContain('sandbox="allow-scripts"');
    expect(download).toContain("type:'play'");
  });
});

it("encodes a two-frame GIF with a readable palette and frame durations", async () => {
  const { gifEncoder } = await import("../../src/lib/video/animation-gif.js");
  const { default: sharp } = await import("sharp");
  const encoder = gifEncoder(32, 32);
  const frame = Uint8Array.from({ length: 32 * 32 * 4 }, (_, i) => (i * 13 + Math.floor(i / 41)) % 256);
  encoder.add(frame, 10);
  encoder.add(frame.reverse(), 10);
  const bytes = Buffer.from(await encoder.finish().arrayBuffer());
  const image = sharp(bytes, { animated: true });
  expect(await image.metadata()).toMatchObject({ format: "gif", pages: 2, width: 32, pageHeight: 32, delay: [100, 100] });
  expect((await image.raw().toBuffer()).length).toBeGreaterThanOrEqual(32 * 32 * 2 * 3);
});


describe("animation pricing and version boundaries", () => {
  const pricing = { inputTokensPer1M: 1000, cachedInputTokensPer1M: 100, outputTokensPer1M: 2000 };
  const channel = { kind: "openai", model: "motion", baseURL: "https://example.org/v1", apiKey: "example", animationPricing: pricing, animationMinBalance: 0, animationMaxOutputTokens: 8000 };
  it("requires three explicit nonnegative USD rates, valid conversion terms and a bounded output limit", () => {
    expect(animationChannelReady(channel)).toBe(true);
    for (const balance of [undefined, null, -1, 0.5, 10001]) {
      expect(animationChannelReady({ ...channel, animationMinBalance: balance })).toBe(false);
    }
    expect(animationChannelReady({ ...channel, animationPricing: { ...pricing, cachedInputTokensPer1M: 0.5, cnyPerUsd: 7.1234, multiplier: 0.1 } })).toBe(true);
    for (const rate of [undefined, null, -1, 0.00001, 1000001]) {
      expect(animationChannelReady({ ...channel, animationPricing: { ...pricing, cachedInputTokensPer1M: rate } })).toBe(false);
    }
    for (const changes of [{multiplier:-1},{multiplier:null},{multiplier:0.12345},{cnyPerUsd:0},{cnyPerUsd:NaN},{cnyPerUsd:"7"}]) {
      expect(animationChannelReady({ ...channel, animationPricing: { ...pricing, ...changes } })).toBe(false);
    }
    expect(animationChannelReady({ ...channel, animationMaxOutputTokens: 100001 })).toBe(false);
  });
  it("rounds once per call, accounting for cached and noncached input separately", () => {
    const usage = { inputTokens: 500, cachedInputTokens: 1000, outputTokens: 200 };
    expect(animationCharge(pricing, usage)).toBe(70);
    expect(animationCharge(pricing, { ...usage, outputTokens: 201 })).toBe(71);
    expect(animationCharge({ inputTokensPer1M: 0, cachedInputTokensPer1M: 0, outputTokensPer1M: 0 }, usage)).toBe(0);
    expect(() => animationCharge(pricing, { ...usage, inputTokens: Number.MAX_SAFE_INTEGER })).toThrow();
  });
  it("holds the next model request after a pause or top-up and leaves the receipt unchanged", () => {
    const receipt = { usage: { credits: 3, pauseAt: 0 }, cost: 2, status: "running", message: { text: "Done" } };
    expect(settledAnimationStep(receipt, "paused")).toMatchObject({ status: "paused", usage: { credits: 5 } });
    expect(settledAnimationStep(receipt, "running")).toMatchObject({ status: "running", usage: { credits: 5 } });
    expect(receipt.usage.credits).toBe(3);
  });
  it("applies the pause threshold after billing and retains script approval on release", () => {
    const receipt = { usage: { credits: 4, pauseAt: 5 }, cost: 3, status: "running", message: { kind: "script" } };
    expect(settledAnimationStep(receipt, "running")).toMatchObject({ status: "paused", usage: { credits: 7, pauseAt: 0 }, message: { threshold: 5 } });
    expect(settledAnimationStep({ ...receipt, status: "waiting_input" }, "paused")).toMatchObject({ status: "waiting_input", message: { kind: "script", threshold: 5 } });
    expect(receipt.message).not.toHaveProperty("threshold");
    expect(receipt.usage.pauseAt).toBe(5);
  });
  it("keeps a finished result terminal even if the user paused during the request", () => {
    for (const status of ["completed", "failed"]) {
      const receipt = { usage: { credits: 1, pauseAt: 2 }, cost: 1, status, message: {} };
      expect(settledAnimationStep(receipt, "paused")).toEqual({ status, message: {}, usage: { credits: 2, pauseAt: 0 } });
    }
  });
  it("keeps internal metadata private and does not inherit billing consent, links or ratings", () => {
    const previous = { favorite: true, credits: 31, background: true, rating: 5, shareHash: "secret", shareUntil: 999, requestDigest: "digest", terms: "quote", autoApprove: true, channel: "alpha" };
    const visible = publicUsage({ ...previous, pendingSettlement: { cost: 4, changes: ["private"] } });
    expect(visible.pendingCost).toBe(4);
    expect(visible).not.toHaveProperty("pendingSettlement");
    for (const key of ["terms", "shareHash", "shareUntil", "requestDigest", "autoApprove"]) expect(visible).not.toHaveProperty(key);
    const next = nextUsage(previous, { photos: [{ id: 3 }] }, 6);
    expect(next).toMatchObject({ favorite: true, duration: 6, credits: 0, background: false, written: false, channel: "alpha", photos: [{ id: 3 }] });
    for (const key of ["autoApprove", "shareHash", "rating", "shareUntil", "requestDigest"]) expect(next).not.toHaveProperty(key);
  });
});

describe("storyboard and playback contracts", () => {
  const files = new Map([[MANIFEST, JSON.stringify(script)], [scenePath(1), JSON.stringify(shot)], [scenePath(2), JSON.stringify(shot)]]);
  it("retains script direction, never model-supplied asset references", () => {
    const first = { ...script.scenes[0], narration: "  Welcome  ", transition: "slide", voiceId: "unowned", imageId: "unowned" };
    const plan = validatedPlan({ ...script, music: "unowned", scenes: [first, script.scenes[1]] }, 4);
    expect(plan.scenes[0]).toEqual({ ...script.scenes[0], narration: "Welcome", transition: "slide" });
    expect(plan).not.toHaveProperty("music");
    expect(() => checkProject({ ...html, promptDuration: 5 }, files)).toThrow();
  });
  it("discards a truncated batch even when the first write is complete", () => {
    const calls = [call("write_scene", { index: 1, ...shot }), call("complete")];
    const result = applyToolCalls(html, { tool_calls: calls }, files, true, true);
    expect(result.changes.size).toBe(0);
    expect(result.status).toBe("running");
    expect(result.results.map(row => row.tool_call_id)).toEqual(calls.map(row => row.id));
    expect(result.results.every(row => !JSON.parse(row.content).ok)).toBe(true);
    expect(applyToolCalls(html, {}, files, true).status).toBe("running");
  });
  it("rejects duplicate targets, independent clocks and out-of-bounds opacity", () => {
    expect(() => checkScene({ ...shot, tracks: [...shot.tracks, ...shot.tracks] }, 2)).toThrow();
    expect(() => checkScene({ ...shot, html: shot.html + shot.html }, 2)).toThrow();
    expect(() => checkScene({ ...shot, html: shot.html + svg }, 2)).toThrow();
    expect(() => checkScene({ ...shot, css: "#hero{animation:move 1s}" }, 2)).toThrow();
    expect(() => checkScene({ ...shot, tracks: [{ ...shot.tracks[0], to: { opacity: 2 } }] }, 2)).toThrow();
    expect(() => checkSvg(svg.replace('dur="1s"', 'dur="0s"'))).toThrow();
  });
  it("enforces review budgets and scopes local revisions", () => {
    expect(reviewSamples(html, files, 0)).toEqual([]);
    expect(reviewSamples(html, files, 1)).toHaveLength(1);
    expect(reviewSamples(html, files, 12, 2)).toEqual([{ index: 2, time: 3.3 }]);
    expect(reviewSamples({ ...html, kind: "svg" }, files, 1)).toHaveLength(1);
    const scenes = timeline(files);
    expect(sceneRequest("@分镜2：放大标题", scenes)).toEqual({ scene: 2, text: "放大标题" });
    expect(sceneRequest("@scene1 Change title", scenes)).toEqual({ scene: 1, text: "Change title" });
    expect(sceneRequest("@scene3 Unknown", scenes)).toBeNull();
    expect(sceneRequest("@scene1", scenes)).toBeNull();
    expect(sceneRequest("@分镜2 修改", null)).toBeNull();
    expect(sceneRequest("@分镜 修改", scenes)).toBeNull();
    expect(sceneRequest("Change title", undefined, 1)).toBeNull();
    expect(sceneRequest("@scene2 Change title", scenes, 1)).toBeNull();
    expect(sceneRequest("Change all titles", null)).toEqual({ text: "Change all titles" });
  });
  it("keeps only bounded, deduplicated HTTPS citations from the provider", () => {
    const citation = url => ({ type: "url_citation", url_citation: { url } });
    const sources = researchSources([null, {}, ...["https://example.org/#a", "https://example.org/#b", "http://example.org", "https://a:b@example.org", "invalid"].map(citation)]);
    expect(sources).toEqual([{ url: "https://example.org/", title: "example.org" }]);
    expect(researchSources(Array.from({ length: 20 }, (_, i) => citation(`https://example.org/${i}`)))).toHaveLength(6);
  });
  it("embeds the offline engine and does not publish project identifiers or disabled captions", () => {
    const scene = { ...shot, start: 0, duration: 2, imageId: "private-id", narration: "hidden words" };
    const doc = sceneDocument([scene], 1280, 720, 2, "off", { "private-id": "data:image/webp;base64,AA==" });
    const player = previewDocument("html", doc, false, "window.gsap={};");
    expect(player).toContain("<script data-engine>window.gsap={};</script>");
    expect(player).not.toMatch(/private-id|hidden words|cdnjs/);
    const poster = previewDocument("html", doc, false, "", 2, 1.3);
    expect(poster).toContain("window.mainTimeline.pause(1.3)");
    expect(poster).not.toContain("setInterval");
    expect(previewDocument("svg", svg, false, "", 4)).toContain("const total=4;");
  });
  it("represents silence and looping audio without inventing samples", () => {
    expect(waveform([1, -0.5], 2, 2, false, 4)).toEqual([14, 7, 0, 0]);
    expect(waveform([1, -0.5], 2, 2, true, 4)).toEqual([14, 7, 14, 7]);
  });
});


describe("animation provider streams", () => {
  const chunk = (delta, finish_reason = null) => ({ choices: [{ index: 0, delta, finish_reason }] });
  const first = chunk({ tool_calls: [{ index: 0, id: "a", function: { name: "write_scene", arguments: '{"index":' } }] });
  it("joins fragments by index and waits for the final usage event", async () => {
    const usage = { prompt_tokens: 200, completion_tokens: 80 };
    const result = await collectAnimationStream([first, chunk({ tool_calls: [
      { index: 1, id: "b", function: { name: "complete", arguments: "{}" } },
      { index: 0, function: { arguments: "2}" } },
    ] }), chunk({}, "tool_calls"), { choices: [], usage }]);
    expect(result.usage).toEqual(usage);
    expect(result.choices[0].message.tool_calls.map(item => item.function.arguments)).toEqual(['{"index":2}', "{}"]);
  });
  it("does not treat EOF or a changed tool ID as a finished response", async () => {
    await expect(collectAnimationStream([first])).rejects.toThrow();
    await expect(collectAnimationStream([first, chunk({ tool_calls: [{ index: 0, id: "b" }] }, "tool_calls")])).rejects.toThrow();
  });
});

it("validates path drawing, easing and the last staggered target against the scene duration", () => {
  const html = '<svg viewBox="0 0 30 30"><path class="trace" d="M0 0L10 10"/><path class="trace" d="M0 0L20 20"/></svg>';
  const trace = { target: ".trace", start: 0.25, duration: 1, ease: "linear", stagger: 0.75, from: { strokeDashoffset: 1 }, to: { strokeDashoffset: 0 } };
  const validate = overrides => checkScene({ html, css: "", tracks: [{ ...trace, ...overrides }] }, 2);
  expect(() => validate({})).not.toThrow();
  for (const invalid of [{ stagger: 0.8 }, { stagger: -1 }, { stagger: Infinity }, { ease: "bounce" }, { to: { strokeDashoffset: "100%" } }]) {
    expect(() => validate(invalid)).toThrow();
  }
});


describe("animation workspace samples", () => {
  it.each(ANIMATION_RATIOS)("keeps %s examples within the same format limits as generated artwork", ratio => {
    const svg = animationStudy("svg", ratio, 8, true).preview.match(/<svg[\s\S]*?<\/svg>/)[0];
    checkSvg(svg);
    for (const subject of ["sound", "orbit", "history"]) {
      const palette = animationStyles.find(style => style.id === "ink");
      const { scenes, sources } = animationStudy("html", ratio, 8, true, subject, palette);
      expect(scenes).toHaveLength(3);
      expect(scenes.at(-1).start + scenes.at(-1).duration).toBeCloseTo(8);
      for (const scene of scenes) {
        checkScene(scene, scene.duration);
        expect(scene.html).toContain(palette.paper);
        expect(scene.css).toContain(palette.ink);
        expect(JSON.parse(sources[scenePath(scene.index)])).toEqual({ html: scene.html, css: scene.css, tracks: scene.tracks });
      }
    }
  });
});


describe("spoken explainer direction", () => {
  it("defaults to same-model speech and keeps the explicit voice override", () => {
    const intent = directBrief("给我生成一个中国历史朝代更替的讲解视频");
    expect(intent).toMatchObject({ lesson: true, history: true, spoken: true, seconds: 60, noVoice: false });
    expect(narrationChannel({ model: "original" })).toMatchObject({ model: "original", animationAudioVoice: "", speechRequested:true });
    expect(audioRequest("")).toEqual({ modalities:["text","audio"],audio:{ format:"mp3" } });
    expect(audioRequest(null)).toBeNull();
    expect(audioRequest("user").audio.voice).toBe("user");
    expect(narrationChannel({ animationAudioVoice: "myVoice" }).animationAudioVoice).toBe("myVoice");
    expect(directBrief("20秒历史讲解，只要背景音乐，无字幕")).toMatchObject({ seconds: 20, noVoice: true, noCaptions: true });
    expect(plannedShots("60 秒，15 个分镜",60)).toBe(15);
    expect(plannedShots("History",120)).toBe(17);
  });
  it("uses the provider default without a library, validates suggestions and respects an explicit voice", () => {
    const sound = soundDefaults("中国历代王朝更替讲解");
    expect(soundFlags(sound)).toMatchObject({ nativeVoice:true, autoSound:true });
    expect(sound.captions).toBe("outline");
    const voices = [{id:"first"},{id:"second"}];
    const plan = validatedPlan({ ...script, voice:"first", delivery:"Slow and clear", audience:"高一学生", premise:"朝代为何更替？" },4,{voices});
    expect(applySound(plan,sound).voice).toBeNull();
    expect(applySound(plan,sound,voices).voice).toBe("first");
    expect(applySound(plan,{ ...sound, voice:{ mode:"native",id:"second" } },voices).voice).toBe("second");
    expect(validatedPlan({ ...script, voice:"unlisted" },4,{voices})).not.toHaveProperty("suggestedVoice");
    expect(deliveryBrief(sound, {},plan.delivery)).toBe("Slow and clear");
    expect(deliveryBrief({ tone:"custom", custom:" 清晰断句 " }, {},plan.delivery)).toBe("清晰断句");
    expect(soundFlags(soundDefaults("历史，静音"))).toMatchObject({ nativeVoice:false, autoSound:false });
    expect(soundFlags(soundDefaults("只要人声"))).toMatchObject({ nativeVoice:true, autoSound:false });
    expect(soundDefaults("只要背景音乐，无字幕")).toMatchObject({ voice:{mode:"off"}, music:"original", effects:false, captions:"off" });
  });
  it("separates uploaded speech, music, incidental effects and captions", () => {
    const choice = { voice:{ mode:"upload", id:"speech" }, music:"upload",trackId:"track", effects:true, captions:"off" };
    const plan = applySound(script,choice);
    expect(plan).toMatchObject({ speechAsset:"speech",musicAsset:"track",originalMusic:false,music:null,captions:"off" });
    expect(soundFlags(choice)).toMatchObject({ nativeVoice:false, autoSound:true });
    const files = new Map([[MANIFEST,JSON.stringify(plan)],[scenePath(1),JSON.stringify({ ...shot,score:["air","bell"].map(sound => ({ sound,start:0,duration:1,gain:.5 })) })]]);
    // New projects duck at playback time, not twice (in the notes AND on the bus).
    const fx=mixPlan(plan,timeline(files),projectScore(files,4),4).find(t=>t.kind==="effects");
    expect(fx.cues).toMatchObject([{sound:"air",gain:.5}]);
    expect(fx.cues[0].gain*mixGain(fx,.5)).toBeCloseTo(.19);
    files.set(MANIFEST,JSON.stringify({ ...plan,originalMusic:true,effects:false }));
    const music=mixPlan(plan,timeline(files),projectScore(files,4),4).find(t=>t.kind==="score");
    expect(music.cues).toMatchObject([{sound:"bell",gain:.5}]);
    expect(music.cues[0].gain*mixGain(music,.5)).toBeCloseTo(.19);
  });
  it("preserves silent time and the same caption cuts in the SRT and preview", () => {
    const narration = "漫长的历史中，王朝为何更替？";
    expect(narrationFits(narration,1)).toBe(false);
    expect(narrationFits(narration,5)).toBe(true);
    const scenes = [{ duration:1.25 },{ duration:5,narration }];
    const cues = captionChunks(narration,400);
    const srt = subtitleFile(scenes,400);
    expect(cues.length).toBeGreaterThan(1);
    expect(srt).toContain("00:00:01,250 --> ");
    expect(srt).toContain(" --> 00:00:06,250");
    const timed=shotCaptions(scenes[1],400);
    expect(timed.map(c=>c.text)).toEqual(cues.map(c=>c.text));
    expect(timed.at(-1).end).toBe(5);
    expect(sceneDocument(scenes,400,300,6.25,"outline")).toContain(JSON.stringify(timed));
    for (const cue of cues) expect(srt).toContain(cue.text);
  });
  it("requires spoken copy and does not couple captions to audio availability", () => {
    const direction = directBrief("历史科普");
    const files = new Map([[MANIFEST, '{"scenes":[]}']]);
    const propose = (data, nativeVoice, noCaptions = false) => applyToolCalls({ ...html, nativeVoice, direction: { ...direction, voiced: nativeVoice, noCaptions } }, { tool_calls: [call("confirm_script", data)] }, files);
    const data = { ...script, scenes: script.scenes.map(item => ({ ...item, narration: "秦统一六国。" })) };
    expect(propose(script, true).problem).toMatch(/spoken/);
    expect(propose(data, false).question.plan.captions).toBe("outline");
    expect(propose(data, true, true).question).toMatchObject({ voiceSteps: 2, plan: { captions: "off" } });
    // More narrated shots than the mix can hold goes back to the director with
    // both numbers. It is not passed on to the author at approval.
    const crowded = (voiceInputs, nativeVoice = true) => applyToolCalls({ ...html, nativeVoice, direction: { ...direction, voiced: nativeVoice, voiceInputs } }, { tool_calls: [call("confirm_script", data)] }, files);
    const refused = crowded(1);
    expect(refused.question).toBeUndefined();
    expect(refused.problem).toMatch(/2 narrated shots/);
    expect(refused.problem).toMatch(/at most 1 carry narration/);
    expect(crowded(2).question).toMatchObject({ voiceSteps: 2 });
    // A film without generated speech has no such limit.
    expect(crowded(1, false).question.kind).toBe("script");
    expect(captionMode(data)).toBe("outline");
    expect(captionMode({ ...data, captions: "off" })).toBe("off");
  });
  it("accepts separate channels and successive moves but not competing opacity tracks", () => {
    const first = shot.tracks[0];
    const movement = { ...first, from: { x: 0 }, to: { x: 40 } };
    expect(() => checkScene({ ...shot, tracks: [first, movement, { ...first, start: 1 }] }, 2)).not.toThrow();
    expect(() => checkScene({ ...shot, tracks: [first, { ...first, start: .5 }] }, 2)).toThrow(/Overlapping opacity/);
    const alias = { ...shot, html:'<h1 id="hero" class="other">秦</h1>' };
    expect(() => checkScene({ ...alias, tracks:[first,{ ...first,target:".other" }] },2)).toThrow(/Overlapping opacity/);
    expect(() => checkScene({ ...alias, tracks:[first,{ ...movement,target:".other" }] },2,true)).not.toThrow();
    expect(() => checkScene({ ...shot,html:'<div id="hero"></div>' },2,true)).toThrow(/keyword/);
  });
});


describe("uninterrupted production and selective visual recovery",()=>{
  const rows=Array.from({length:9},(_,i)=>({...script.scenes[0],shotId:`id${i+1}`,duration:i===8?6:6.75,voiceId:`take-${i}`,narration:"line",subtitles:[{text:"line",start:0,end:1}]}));
  const project={kind:"html",promptDuration:60,visualOnly:true,productionEdit:true,fillOnly:true};
  const saved=count=>new Map([[MANIFEST,JSON.stringify({scenes:rows,music:"bed"})],...rows.slice(0,count).map((_,i)=>[scenePath(i+1),JSON.stringify(shot)])]);
  const file=files=>({mode:"scenes",scenes:timeline(files)});
  const old={status:"failed",steps:24,errorCode:"ANIMATION_STEP_LIMIT",usage:publicUsage({nativeVoice:true,credits:24})};
  const draw=index=>call("write_scene",{index,...shot});
  it("repairs the ninth visual without re-authorizing or rewriting any of nine recordings",()=>{
    const files=saved(8);
    const work=fillWork(old,file(files),["id9"]);
    expect(work).toMatchObject({onlyScene:[9],deferredVisuals:[],nativeVoice:false,voicePending:false});
    const next={...nextUsage({},{nativeVoice:true,credits:24},60),...work};
    expect(publicUsage(next)).toMatchObject({credits:0,fullNarration:true,recordingEnabled:false,pendingVisuals:[9]});
    const result=applyToolCalls(project,{tool_calls:[draw(9)]},files,false,false,next.onlyScene);
    expect(result.status).toBe("completed");
    expect([...result.changes.keys()]).toEqual([scenePath(9)]);
    const repaired=new Map([...files,...result.changes]);
    expect(timeline(repaired).every(s=>s.ready)).toBe(true);
    expect(repaired.get(MANIFEST)).toBe(files.get(MANIFEST));
    expect(()=>checkProject(project,repaired)).not.toThrow();
  });
  it("stops on the chosen subset, keeps all other gaps and allows another selection",()=>{
    const files=saved(6);
    const work=fillWork({...old,status:"paused"},file(files),["id9","id7"]);
    expect(work).toMatchObject({onlyScene:[7,9],deferredVisuals:[8]});
    const subset={...project,partialFill:true};
    const first=applyToolCalls(subset,{tool_calls:[draw(7),call("complete")]},files,false,false,work.onlyScene);
    expect(first.status).toBe("running");
    const savedFirst=new Map([...files,...first.changes]);
    const last=applyToolCalls({...subset,revised:[7]},{tool_calls:[draw(9),call("complete")]},savedFirst,false,true,work.onlyScene);
    expect(last).toMatchObject({status:"paused",awaitingShots:true});
    const current=new Map([...savedFirst,...last.changes]);
    const paused={status:"paused",usage:publicUsage({...work,revised:[7,9],awaitingShots:true})};
    expect(paused.usage.pendingVisuals).toEqual([8]);
    expect(fillWork(paused,file(current),["id8"])).toMatchObject({onlyScene:[8],deferredVisuals:[]});
    expect(()=>checkProject(project,current)).toThrow(/scene 8/);
  });
  it("rejects stale selections, locked or unsettled shots and writes outside consent",()=>{
    const files=saved(7),board=file(files);
    for (const ids of [[],["id1"],["gone"],["id8","id8"],["id9","gone"]]) expect(fillWork(old,board,ids)).toBeNull();
    board.scenes[8].locked=true;
    expect(fillWork(old,board,["id9"])).toBeNull();
    for (const change of [{status:"running"},{status:"completed"},{busy:true},{pendingEdit:{}},{usage:{pendingCost:5}},{usage:{timing:{}}}]) {
      expect(fillableShots({...old,...change},board)).toEqual([]);
    }
    for (const command of [draw(1),draw(9),call("set_duration",{duration:12}),call("confirm_script",script),call("write_score",{index:1,score:[]})]) {
      expect(applyToolCalls({...project,autoSound:true},{tool_calls:[command]},files,false,false,[8]).changes.size).toBe(0);
    }
  });
  it("allows longer boards and progress beyond 24 calls, but detects repeated rewrites",()=>{
    const scenes=Array.from({length:30},(_,i)=>({...script.scenes[0],shotId:`s${i}`,transition:"cut"}));
    expect(validatedPlan({scenes},60).scenes).toHaveLength(30);
    expect(planProblem(scenes)).toBe("");
    expect(arrangementConflict(scenes,arrangementRows(scenes),false)).toBeNull();
    let usage={};
    const step=i=>productionProgress(usage,{changes:new Map([[scenePath(i),"visual"]]),names:["write_scene"],status:"running"});
    for (let i=1;i<=30;i++) usage=step(i);
    expect(usage.stalled).toBe(0);
    for (let i=0;i<STALL_THRESHOLD;i++) usage=step(1+i%2);
    expect(usage.stalled).toBe(STALL_THRESHOLD);
    expect(step(31).stalled).toBe(0);
  });
});
