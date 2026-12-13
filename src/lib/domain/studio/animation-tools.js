import {compositions} from "../../video/shot-composition.js";
import { instruments } from "../../video/animation-score.js";

// 只注册运行时实际支持的工具。新 HTML 工程用独立分镜，旧版仍可读写 index.html。
const string = { type: "string" }, number = { type: "number" };
const array = items => ({ type: "array", items });
const object = (properties, required = Object.keys(properties)) => ({ type: "object", properties, required, additionalProperties: false });
const tool = (name, description, properties = {}, required) => ({ type: "function", function: { name, description, parameters: object(properties, required) } });
export const photoSearch = tool("search_photos", "Find stock photography for the user to select in Media. Use a short non-sensitive English subject. Never send personal details, brand secrets or text from supplied files.", { query: string });
const question = tool("ask_user_question", "Ask one precise question, optionally with short choices. Wait for the reply.", { question: string, options: array(string) }, ["question"]);
const report = tool("report_error", "Stop when the request cannot be fulfilled.", { error: string });
// Local paths share a 24-unit grid and need no network, fonts or external sprite.
const icons = [
  ["chart growth data 增长 数据", "M3 3V21H21M6 15L11 9L15 12L21 5M16 5H21V10"],
  ["arrow right next 箭头 下一步", "M2 12H22M14 4L22 12L14 20"],
  ["check success 完成 成功", "M3 12L9 18L21 5"],
  ["clock time 时间 时钟", "M12 2A10 10 0 1 0 12 22A10 10 0 1 0 12 2M12 6V12L17 15"],
  ["pin map location 地图 定位", "M12 22Q4 15 4 10A8 8 0 0 1 20 10Q20 15 12 22ZM12 7A3 3 0 1 0 12 13A3 3 0 1 0 12 7"],
  ["product package box 产品 包裹", "M2 7L12 2L22 7V17L12 22L2 17ZM2 7L12 12L22 7M12 12V22M7 5L17 10"],
  ["bag shopping retail 购物 商店", "M4 8H20L21 21H3ZM8 11V6A4 4 0 0 1 16 6V11"],
  ["person user 用户 人物", "M12 2A4 4 0 1 0 12 10A4 4 0 1 0 12 2M3 21C3 10 21 10 21 21Z"],
  ["heart like favorite 爱心 收藏", "M12 21L3 12C-2 5 7 0 12 7C17 0 26 5 21 12Z"],
  ["star rating 星星 评分", "M12 2L15 9L22 10L17 15L18 22L12 18L6 22L7 15L2 10L9 9Z"],
  ["book study education 书本 教育", "M12 6Q8 3 2 4V19Q8 18 12 21Q16 18 22 19V4Q16 3 12 6V21"],
  ["light idea bulb 灯泡 创意", "M9 18V16C0 7 9 2 12 2S24 7 15 16V18ZM10 22H14"],
  ["phone mobile 手机", "M6 2H18V22H6ZM10 19H14"],
  ["camera photo 相机 图片", "M2 7H7L9 4H15L17 7H22V20H2ZM12 9A4 4 0 1 0 12 17A4 4 0 1 0 12 9"],
  ["leaf nature green 叶子 自然", "M5 19Q0 5 21 3Q20 23 5 19ZM2 22L15 9"],
  ["energy lightning power 闪电 能量", "M14 2L4 14H11L10 22L20 10H13Z"],
];
export function searchIcons(query) {
  if (typeof query !== "string") return [];
  const terms = query.trim().slice(0, 80).toLowerCase().split(/\s+/).filter(Boolean);
  return icons.filter(([name]) => terms.some(term => name.includes(term))).slice(0, 4)
    .map(([name, d]) => ({ name: name.split(" ")[0], d }));
}
const iconSearch = tool("search_icon", "Find local outline icon paths. Query a short keyword like chart, arrow, check, clock, pin, product, bag, person, heart, star, book, idea, phone, camera, leaf or energy. Use returned d on an inline SVG path with viewBox 0 0 24 24, fill none and a visible stroke.", { query: string });
const shared = [
  question, report, iconSearch,
  tool("contract_check", "Check the current work for missing scenes or invalid animation structure."),
  tool("complete", "Finish after successful checks. Include a short summary.", { message: string }),
];
const duration = tool("set_duration", "Set the total duration in whole seconds.", { duration: number });
const edit = tool("edit_file", "Replace a unique exact substring in the current file, keeping unrelated content unchanged.", { before: string, after: string });
const frame = object({ x: number, y: number, scale: number, rotate: number, opacity: number, strokeDashoffset: number }, []);
const track = object({ target: string, start: number, duration: number, from: frame, to: frame,
  ease: { type: "string", enum: ["linear", "inOut", "out", "in"] },
  stagger: { type: "number", minimum: 0, description: "Delay per matched element in DOM order, in seconds. End all elements inside the scene." },
}, ["target", "start", "duration", "from", "to"]);
const script = tool("confirm_script", "Propose scenes for approval, at least 0.5 seconds each. Include style, titles, visual action, and duration in seconds. Durations must sum to the requested total. Add concise narration for captions and voiceover, plus a transition to each scene. Wait for approval.", {
  title: string, style: string,
  premise: { type:"string", description:"In the audience's language, the central question and takeaway. Max 160 characters." },
  audience: { type:"string", description:"Intended viewer in the user's language. Max 60 characters." },
  delivery: { type:"string", description:"One consistent vocal performance direction, without spoken text, max 140 characters." },
  voice: { type:"string", description:"Best matching native voice ID from the supplied roster; empty if unavailable." }, scenes: array(object({ title: string, description: string, duration: number, narration: string,
    intent:{type:"string",description:"What new idea this shot demonstrates, in the audience language. Not dialogue or code. Up to 120 characters."},
    handoff:{type:"string",description:"Last pose and visual element carried into the next shot, in the audience language, up to 100 characters."},
    sources:{type:"array",items:{type:"integer",minimum:1,maximum:6},maxItems:6,description:"Optional one-based citations into the supplied research source list. Omit when not supported."},
    composition:{type:"string",enum:compositions.map(([id])=>id),description:"Pick a shot composition appropriate to the explanation and vary it across the film."},
    transition: { type: "string", enum: ["cut", "fade", "slide"] } }, ["title", "description", "duration"])),
}, ["title", "style", "scenes"]);
const score = { type: "array", maxItems: 64,
  description: "Original audio cues timed to the shot in local seconds. MIDI note 60=C4, endNote for glides. Use [] for intentional silence.",
  items: object({ sound: { type: "string", enum: instruments }, start: number, duration: number,
    note: { type: "number", minimum: 28, maximum: 96 }, endNote: number, gain: { type: "number", minimum: .01, maximum: 1 },
  }, ["sound", "start", "duration"]),
};
const sceneTools = audio => [
  tool("read_scene", "Read one scene by its 1-based number.", { index: { type: "integer" } }),
  tool("write_scene", "Create or replace one scene by 1-based index. HTML fragment, local CSS and motion tracks and optional audio score. Use a simple #id or .class per target. Times relative to scene in seconds. x/y in px, rotate in degrees. No scripts, outside URLs, feTurbulence, feDisplacementMap or CSS animations. Avoid overlapping keyframes on the same property.", { index: { type: "integer" }, html: string, css: string, tracks: array(track), ...audio }),
];
const legacy = [tool("read_file", "Read index.html."), tool("write_file", "Replace the entire index.html.", { path: string, content: string }), edit, duration];
export function animationTools(kind, mode, autoSound = false) {
  const audio = autoSound ? { score } : {};
  const soundTools = autoSound ? [tool("write_score", "Replace only the score for one finished shot (1-based, SVG is 1). Leave artwork intact.", { index: { type: "integer" }, score })] : [];
  if (kind === "svg") return [...shared, ...soundTools, tool("read_svg", "Read animation.svg."), tool("write_svg", "Save one standalone SMIL SVG and its separate soundtrack when enabled.", { content: string, ...audio }), edit, duration];
  if (mode === "legacy") return [...shared, ...legacy];
  if (mode === "plan") return [script, question, report];
  return [...shared, ...soundTools, ...sceneTools(audio), script];
}
