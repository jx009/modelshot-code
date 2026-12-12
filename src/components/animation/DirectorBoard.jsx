"use client";

import { useState } from "react";
import { AudioLines, Check, Clapperboard, Mic, Sparkles, Play, FileText } from "lucide-react";
import { directBrief, narrationFits } from "@/lib/video/animation-director";
import { Poster } from "./AnimationTimeline";

const pad = n => String(n).padStart(2, "0");
const clock = n => `${pad(Math.floor(n / 60))}:${pad(Math.floor(n % 60))}${Number.isInteger(n) ? "" : `.${Math.round(n * 10) % 10}`}`;

// These are layout sketches, never represented as rendered frames.
function Sketch({ history, index, title, palette }) {
  const [paper, ink, accent] = palette;
  const x = 75 + index * 79 % 240;
  return <svg aria-hidden="true" viewBox="0 0 400 176" preserveAspectRatio="xMidYMid slice">
    <rect width="400" height="176" fill={paper}/>
    {history ? <>
      <circle cx={x} cy={55 + index % 3 * 10} r="31" fill={accent}/>
      {[0, 1, 2].map(row => <path key={row} fill={ink} opacity={.14 + row * .19}
        d={`M-10 180 L-10 94 ${Array.from({ length: 46 }, (_, i) => `L${i * 10} ${Math.round(78 + row * 32 + Math.sin(i / 4 + row + index) * 25 + Math.cos(i * 7 + index * row) * 9)}`).join(" ")} V180 Z`}/>)}
      <g transform={`translate(${330-x*.55} 77)`} fill={ink}>
        <path d="M-4 65V-12H-2V65M-22 65H20L16 38H-17Z"/>
        {[0, 14, 29].map((y,i) => <path key={y} transform={`translate(0 ${y}) scale(${1+i*.24})`} d="M-24 4Q-10 6-3-5Q6 6 20 4L16 8H-20Z M-14 7H10V16H-14Z"/>)}
      </g>
      <path d="M0 155Q123 118 217 152T420 135V180H0Z" fill={ink}/>
      <path d="M188 143Q260 146 207 157T230 179L290 179Q184 159 226 155T188 143" fill={paper} opacity=".65"/>
      <text x="25" y="42" fill={ink} fontSize="19" fontFamily="serif" style={{ writingMode: "vertical-rl" }}>{title.slice(0, 5)}</text>
    </> : <g transform={`translate(${x} 86) rotate(${index * 23 - 25})`}>
      {Array.from({ length: 9 }, (_, i) => <ellipse key={i} rx={100+i*6} ry={29 + i * 4} stroke={ink} strokeWidth="1.2" opacity={.18+i*.06} fill="none" transform={`rotate(${i*5})`}/>)}
      <circle r="39" fill={accent}/><circle cx="95" cy="-21" r="9" fill={ink}/>
      <path d="M-190 0H190 M0 -112V112" stroke={ink} strokeDasharray="3 6" opacity=".45"/>
    </g>}
    </svg>;
}

export function productionPhase(run, scenes, session, zh) {
  const t = (a, b) => zh ? a : b;
  if (run.usage.researchPending) return t("查找资料与出处", "Researching sources");
  if (run.usage.voiceLead) return t("录制首段旁白", "Recording opening narration");
  if (run.usage.voicePending) return t("正在录制解说词", "Recording narration");
  if (run.usage.reviewPending) return t("检查关键帧与文字排版", "Reviewing frames and type");
  if (session.messages.at(-1)?.problem) return t("调整未通过检查的内容", "Refining flagged details");
  if (session.kind === "svg") return t("绘制图形与运动路径", "Drawing and choreographing");
  if (!scenes.length) return t("编写脚本与设计镜头", "Writing the storyboard");
  const next = scenes.findIndex(scene => !scene.ready);
  if (next < 0) return t("核对画面与时间轴", "Checking timeline");
  return t(`绘制第 ${next+1} 镜 · ${scenes[next].title}`, `Rendering ${next+1} · ${scenes[next].title}`);
}

function CopyLine({ scene, i, editCopy, t }) {
  const long = !narrationFits(scene.narration || "", scene.duration);
  if (!editCopy) return <p>{scene.narration}</p>;
  return <label className="an-spoken-copy" data-long={long}>
    <span><Mic size={13}/>{t("解说词", "Narration")} · {scene.duration}s {long && t("建议精简", "Shorten this line")}</span>
    <textarea aria-label={t(`第 ${i+1} 镜解说词`, `Shot ${i+1} narration`)} rows={3} value={scene.narration || ""} maxLength={400} onChange={event => editCopy(i,event.target.value)}/>
  </label>;
}

export default function DirectorBoard({ session, plan, scenes, file, status, running, zh, editCopy, run, onJump }) {
  const [transcript, setTranscript] = useState(false);
  const t = (a, b) => zh ? a : b;
  const history = directBrief(session.messages[0]?.text).history;
  const style = file?.style || plan?.style || "";
  const colors = style.match(/#[a-f0-9]{6}\b/gi);
  const palette = colors?.length >= 3 ? colors : history ? ["#ecdfc6", "#233b39", "#bd4931"] : ["#20263a", "#d1daef", "#ff864c"];
  const ready = scenes.filter(scene => scene.ready).length;
  const voices = scenes.filter(scene => scene.voiceId).length;
  const total = scenes.filter(scene => scene.narration).length;
  const count = scenes.reduce((n,scene) => n + Array.from(scene.narration || "").length,0);
  const next = running && !run.usage.voicePending && !run.usage.researchPending && !run.usage.reviewPending ? scenes.findIndex(scene => !scene.ready) : -1;
  const start = scenes.reduce((list, scene) => [...list, list.at(-1) + scene.duration], [0]);
  return <div className="an-board">
    <header><div className="an-kicker"><Clapperboard size={15}/>{t("分镜手稿", "Storyboard")} <span>{session.ratio}　/　{session.duration}s</span></div>
      <h2>{file?.title || plan?.title || session.name}</h2>
      {plan?.premise && <p className="an-premise">{plan.premise}</p>}
      {style && <details className="an-board-style"><summary>{t("美术方向", "Art direction")}{plan?.audience && ` · ${plan.audience}`}</summary>{style}</details>}
      {scenes.length > 0 && <div className="an-milestones">
        {run.usage.sources?.length > 0 && <span>{run.usage.sources.length} {t("条来源", "sources")}</span>}
        <span>{t("脚本", "Script")} · {count} {t("字", "chars")}</span>
        <span>{t("画面", "Visuals")} · {ready}/{scenes.length}</span>
        {file?.speechAsset ? <span>{t("整片人声", "Full narration")}</span> : (run.usage.speech || voices > 0) && <span>{t("人声", "Voice")} · {voices}/{total}</span>}
        {run.usage.reviewed > 0 && <span>{t("复核", "Checked")} · {run.usage.reviewed} {t("帧", "frames")}</span>}
      </div>}
      <div className="an-kicker"><Sparkles size={14}/>{status}</div>
      <div className="an-sequence" aria-hidden>{scenes.map((scene, i) => <i key={i} style={{ flexGrow: scene.duration }} data-ready={!!scene.ready} data-active={running && next === i}/>)}</div>
      {scenes.length > 0 && <div className="an-board-tabs">
        <button type="button" aria-pressed={!transcript} onClick={() => setTranscript(false)}><Clapperboard size={14}/>{t("分镜卡", "Shots")}</button>
        <button type="button" aria-pressed={transcript} onClick={() => setTranscript(true)}><FileText size={14}/>{t("逐字稿", "Transcript")}</button>
      </div>}
    </header>
    {transcript && scenes.length ? <div className="an-manuscript" onPlayCapture={event => {
      for (const node of event.currentTarget.querySelectorAll("audio")) if (node !== event.target) node.pause();
    }}>
      {scenes.map((scene,i) => <article key={i}>
        <div><time>{clock(start[i])}</time><h3>{scene.title}</h3></div>
        <div><CopyLine {...{ scene,i,editCopy,t }}/>
          {scene.voiceId && <audio aria-label={scene.title} controls preload="none" src={`/api/assets/${encodeURIComponent(scene.voiceId)}`}/>}
        </div>
      </article>)}
    </div> : <div className="an-frames">
      {!scenes.length && [1,2,3].map(i => <div key={i} className="an-skeleton" data-active={running}><Sketch history={history} index={i} title="" palette={palette}/></div>)}
      {scenes.map((scene,i) => {
        const source = scene.ready && file?.sources?.[`scenes/${i+1}.json`];
        return <article key={i} data-active={running && i === next}>
          <div className="an-card-top"><b>{pad(i+1)}</b><time>{clock(start[i])} – {clock(start[i+1])}</time>
            {source && onJump ? <button type="button" onClick={() => onJump(start[i] + scene.duration * .35)}><Play size={12}/>{t("定位预览", "View shot")}</button> : source ? <Check size={15}/> : t("构图示意", "Sketch")}</div>
          <div className="an-frame-art">{source ? <Poster large source={source} scene={scene} width={session.width} height={session.height} captions={file.captions} pictures={file.pictures}/> : <Sketch {...{ history, index:i, title:scene.title, palette }}/>}</div>
          <div className="an-copy"><h3>{scene.title}</h3>
            {editCopy ? <CopyLine {...{ scene,i,editCopy,t }}/> : scene.narration && <p>{scene.voiceId || file?.speechAsset ? <AudioLines size={15}/> : <Mic size={14}/>} {scene.narration}</p>}
            {scene.narration ? <details><summary>{t("画面与运镜", "Visual direction")} · {scene.duration}s</summary>{scene.description}</details> : <p>{scene.description}</p>}
          </div>
        </article>;
      })}
    </div>}
  </div>;
}

// Preserve conversation turns and thresholds. Only adjacent production calls
// collapse; provider diagnostics stay available for support without flooding chat.
export function groupProduction(messages) {
  const groups = [];
  for (const m of messages) {
    if (m.role !== "assistant" || m.kind || m.sources || m.threshold || m.tools?.includes("report_error") || (!m.tools?.length && !m.problem)) {
      groups.push(m); continue;
    }
    if (!groups.at(-1)?.events) groups.push({ id:m.id, events:[] });
    groups.at(-1).events.push(m);
  }
  return groups;
}

export function ProductionLog({ events, zh, status, active, labels }) {
  const t = (a,b) => zh ? a : b;
  const tools = events.flatMap(event => event.tools || []);
  const shots = new Set(events.flatMap(event => event.shots || []));
  const voices = tools.filter(name => ["native_voice","library_voice"].includes(name)).length;
  const summary = [shots.size && t(`${shots.size} 镜已写入`, `${shots.size} shots`), tools.includes("review_frames") && t("已复核关键帧", "Frames reviewed"), voices && t(`${voices} 段人声`, `${voices} voices`)].filter(Boolean);
  const note = events.findLast(event => event.tools?.includes("complete"))?.text;
  return <div className="an-production">
    <strong><AudioLines size={16}/>{active ? status : t("制作记录", "Production")}</strong>
    {summary.length > 0 && <p>{summary.join(" · ")}</p>}
    {shots.size > 0 && <div className="an-shot-list">{[...shots].map(index => <span key={index}><Check size={12}/> {pad(index)}</span>)}</div>}
    {note && <p>{note}</p>}
    <details><summary>{t("查看制作详情", "Production details")} · {events.length}</summary>
      {events.map((event, i) => <div key={event.id}>{pad(i+1)}　{[...new Set(event.tools)].map(name => labels[name] ? t(...labels[name]) : name).join(" · ")} {event.text}{event.problem && <code>{event.problem}</code>}</div>)}
    </details>
  </div>;
}
