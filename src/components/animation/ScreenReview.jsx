"use client";

import {useRef, useState} from "react";
import {MousePointerClick} from "lucide-react";
import {Choice} from "./DirectorControls";
import BoardSection from "./BoardSection";
import "../video/screens.css";

// 确认页上的“操作演示”：哪几段旁白会播放作者交来的真实截图、鼠标点在哪里。
// 作者在这里可以调整每一步：把点击框拖到对的地方、拉到合适的大小，换成自己交来的另一张截图，
// 改这一步做什么（点击、输入、指给观众看、只展示画面）；也可以把整段改回普通画面。
const preview = (id, size) => `/api/assets/${encodeURIComponent(id)}?preview=${size}`;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const round = value => Number(value.toFixed(4));
const verbs = {click: ["点击", "Click"], type: ["输入", "Type in"], point: ["指向", "Point at"]};
const actions = [["click", "点击", "Click"], ["type", "输入文字", "Type"], ["point", "指给观众看", "Point at it"], ["show", "只展示画面", "Just show the screen"]];
// 新加的点击框先放在画面中间，和服务器用同一个默认值。
const DEFAULT_TARGET = [.4, .44, .2, .12];
const SMALLEST = .012;

// 截图上的点击位置。框本身用来拖动，右下角的小方块用来改大小；两者也都能用方向键微调。
function Target({box, label, disabled, onChange, zh}) {
  const [live, setLive] = useState(null);
  const drag = useRef(null);
  const shown = live || box;
  const moved = (dx, dy) => [round(clamp(box[0] + dx, 0, 1 - box[2])), round(clamp(box[1] + dy, 0, 1 - box[3])), box[2], box[3]];
  const sized = (dx, dy) => [box[0], box[1], round(clamp(box[2] + dx, SMALLEST, 1 - box[0])), round(clamp(box[3] + dy, SMALLEST, 1 - box[1]))];
  // 两个按钮共用一套拖动：按下时记住是在挪位置还是在改大小。
  const changeFor = node => node.dataset.change === "size" ? sized : moved;
  function down(event) {
    if (disabled || event.button) return;
    const frame = event.currentTarget.closest(".sr-shot").getBoundingClientRect();
    drag.current = {x: event.clientX, y: event.clientY, width: frame.width, height: frame.height};
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function move(event) {
    const start = drag.current;
    if (start) setLive(changeFor(event.currentTarget)((event.clientX - start.x) / start.width, (event.clientY - start.y) / start.height));
  }
  function up() {
    if (!drag.current) return;
    drag.current = null;
    if (live && live.some((value, i) => value !== box[i])) onChange(live);
    setLive(null);
  }
  function key(event) {
    const step = event.shiftKey ? .05 : .01;
    const delta = {ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]}[event.key];
    if (!delta || disabled) return;
    event.preventDefault();
    onChange(changeFor(event.currentTarget)(...delta));
  }
  const name = label ? `：${label}` : "";
  return <div className="sr-target" data-moving={live ? "" : undefined}
    style={{left: shown[0] * 100 + "%", top: shown[1] * 100 + "%", width: shown[2] * 100 + "%", height: shown[3] * 100 + "%"}}>
    <button type="button" className="sr-move" disabled={disabled} aria-label={(zh ? "点击位置" : "Target") + name + (zh ? "。拖动或用方向键移动" : ". Drag or use the arrow keys to move")}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}/>
    {!disabled && <button type="button" className="sr-size" data-change="size" aria-label={(zh ? "点击框的大小" : "Target size") + name + (zh ? "。拖动或用方向键调整" : ". Drag or use the arrow keys to resize")}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}/>}
  </div>;
}

const minute = seconds => Math.floor(Math.round(seconds) / 60) + ":" + String(Math.round(seconds) % 60).padStart(2, "0");

function StepChoice({label, value, options, disabled, onChange, zh}) {
  const selected = options.get(value) ?? value;
  // 重选当前项不算编辑，否则会清掉这一步的待核对提示。
  function choose(event) {
    if (event.target.value !== value) onChange(event.target.value);
  }
  return <Choice zh={zh} aria-label={label} value={value} disabled={disabled} onChange={choose}
    displayValue={<><small>{label}</small><span title={selected}>{selected}</span></>}>
    {Array.from(options, ([key, text]) => <option key={key} value={key}>{text}</option>)}
  </Choice>;
}

function Step({step, number, size, choices, disabled, editable, onEdit, zh, doubt, anchor}) {
  const t = (cn, en) => zh ? cn : en;
  // 只限制最大预览高度，缩窄时让截图和点击框按同一比例缩放。
  const previewWidth = Math.round(230 * size.w / size.h);
  const verb = verbs[step.action]?.[zh ? 0 : 1];
  const said = step.box ? <>{verb}{step.label ? (zh ? `「${step.label}」` : ` “${step.label}”`) : zh ? "这里" : " here"}{step.text ? (zh ? `，输入“${step.text}”` : `, enter “${step.text}”`) : ""}</>
    : t("展示这个画面", "Show this screen");
  return <li id={anchor} data-doubt={doubt || undefined}>
    <div className="sr-preview">
      <div className="sr-shot" style={{width: previewWidth, aspectRatio: `${size.w} / ${size.h}`, backgroundImage: `url("${preview(step.image, 640)}")`}}>
        {step.box && <Target box={step.box} label={step.label} disabled={disabled} onChange={box => onEdit({box})} zh={zh}/>}
      </div>
    </div>
    <div className="sr-caption">
      <p><b>{number}</b><span>{said}</span></p>
      {doubt && <em className="sr-doubt">{t("这一步系统拿不准，请看一眼：位置或动作不对就改一下。", "The system is not sure about this step. Check the position and the action.")}</em>}
    </div>
    {editable && <div className="sr-edit" role="group" aria-label={t(`第 ${number} 步`, `Step ${number}`)}>
      <StepChoice zh={zh} label={t("截图", "Screenshot")} value={step.image} options={choices.images} disabled={disabled} onChange={image => onEdit({image})}/>
      <StepChoice zh={zh} label={t("动作", "Action")} value={step.action} options={choices.actions} disabled={disabled} onChange={action => onEdit({action})}/>
      {step.action === "type" && <label className="sr-text"><span>{t("输入的内容", "Text to type")}</span>
        <input type="text" value={step.text} maxLength={120} disabled={disabled} placeholder={t("成片里会一个字一个字打出来", "Typed out letter by letter in the film")}
          onChange={event => onEdit({text: event.target.value})}/></label>}
    </div>}
  </li>;
}

export default function ScreenReview({plan, scenes, edits, zh}) {
  const t = (cn, en) => zh ? cn : en;
  const list = plan.writing?.screens || [];
  const originals = new Map(plan.scenes.map(scene => [scene.shotId, scene]));
  const shots = scenes.map((row, index) => ({row, index, replay: originals.get(row.shotId)?.replay})).filter(shot => shot.replay);
  if (!shots.length && !list.length) return null;
  const editable = !!edits && !edits.finished;
  const disabled = !editable || edits.disabled;
  const off = shot => shot.row.replay?.off ?? !!shot.replay.off;
  // 能换上去的只有作者这次交来的界面截图，照片不算。
  const images = new Map();
  for (const item of list) {
    if (item.kind === "picture" || !(item.w > 0 && item.h > 0)) continue;
    const parts = [t(`第 ${item.image} 张`, `No. ${item.image}`)];
    if (item.clip) parts.push(t(`录屏 ${minute(item.at)}`, `recording ${minute(item.at)}`));
    if (item.page || item.name) parts.push(item.page || item.name);
    images.set(item.id, parts.join(" · "));
  }
  const choices = {images, actions: new Map(actions.map(([value, cn, en]) => [value, t(cn, en)]))};
  // 作者改过的和原方案合在一起，就是这一步现在的样子。
  function stepOf(shot, i) {
    const base = shot.replay.steps[i], edit = shot.row.replay || {};
    const image = edit.images?.[i] || base.image;
    const action = edit.actions?.[i] || (base.box ? base.action || "click" : "show");
    const box = action === "show" ? null : edit.boxes?.[i] || base.box || DEFAULT_TARGET;
    return {image, action, box, label: base.label, text: action === "type" ? edit.texts?.[i] ?? base.text ?? "" : ""};
  }
  const sizeOf = (shot, image) => shot.replay.screens[image] || list.find(item => item.id === image) || {w: 16, h: 10};
  // 只记作者改过的东西：没动过的位置传空，服务器按原方案处理。
  const change = (shot, patch) => edits.update(edits.history.rows.map(row => row.shotId === shot.row.shotId ? {...row, replay: {...row.replay, ...patch}} : row));
  function editStep(shot, i, {box, image, action, text}) {
    const put = (key, value) => ({[key]: shot.replay.steps.map((_, k) => k === i ? value : shot.row.replay?.[key]?.[k] ?? null)});
    const patch = {};
    if (box) Object.assign(patch, put("boxes", box));
    if (image) Object.assign(patch, put("images", image));
    if (text !== undefined) Object.assign(patch, put("texts", text));
    if (action) {
      Object.assign(patch, put("actions", action));
      // 给原来只展示的画面加上指示：框先放在中间，作者再拖。
      if (action !== "show" && !stepOf(shot, i).box) Object.assign(patch, put("boxes", DEFAULT_TARGET));
    }
    change(shot, patch);
  }
  const live = shots.filter(shot => !off(shot));
  const used = new Set(live.flatMap(shot => shot.replay.steps.map((_, i) => stepOf(shot, i).image)));
  const idle = list.filter(item => !used.has(item.id));
  // 录屏里系统拿不准的步骤：作者还没动过的才提醒，改过任何一样就算看过了。
  const recorded = list.filter(item => item.clip);
  const doubtful = new Set(recorded.filter(item => item.doubt).map(item => item.id));
  const touched = (shot, i) => ["boxes", "images", "actions", "texts"].some(key => shot.row.replay?.[key]?.[i] != null);
  const doubts = live.flatMap(shot => shot.replay.steps.map((_, i) => doubtful.has(stepOf(shot, i).image) && !!shot.replay.steps[i].box && !touched(shot, i) ? {shot, i} : null).filter(Boolean));
  const anchorOf = (shot, i) => `sr-${shot.row.shotId}-${i}`;
  const noInterface = recorded.length > 0 && recorded.every(item => item.kind === "picture");
  return <BoardSection icon={MousePointerClick} className="sr-review" open={editable} title={t("操作演示", "Screen demos")}
    meta={live.length
      ? recorded.length ? t(`${live.length} 段旁白会演示你录屏里的操作`, `${live.length} ${live.length === 1 ? "shot demonstrates" : "shots demonstrate"} the steps from your recording`)
      : t(`${live.length} 段旁白会播放你的真实截图`, `${live.length} ${live.length === 1 ? "shot plays" : "shots play"} your real screenshots`)
      : t("这一版没有播放截图的段落", "No shot plays a screenshot in this version")}>
    {editable && shots.length > 0 && <p className="sr-hint">{t("橙色框是鼠标会点的位置：不对就直接拖过去，拖右下角可以改大小。每一步用哪张截图、做什么动作都可以在下面改；不想演示的段落可以改回普通画面。",
      "The orange frame is where the pointer goes: drag it into place, or drag its corner to resize. Each step's screenshot and action can be changed below, and a shot can be switched back to a drawn picture.")}</p>}
    {editable && recorded.length > 0 && shots.length > 0 && <p className="sr-hint">{t("这些步骤是从你的录屏里按先后顺序认出来的。录屏里只是挪窗口、悬停这类和教程无关的画面没有用上，列在最下面。",
      "These steps were recognised from your recording, in order. Pictures that only show a window being moved or a hover were left out and are listed at the bottom.")}</p>}
    {noInterface && <p className="sr-hint">{t("这段录屏里没有认出软件或网站的界面，所以没有安排操作演示。", "No software or website screen was recognised in this recording, so no demonstration was staged.")}</p>}
    {editable && doubts.length > 0 && <p className="sr-doubts" role="status">
      <b>{t(`有 ${doubts.length} 步系统拿不准，请先看一眼：`, `${doubts.length} ${doubts.length === 1 ? "step needs" : "steps need"} a look:`)}</b>
      {doubts.map(({shot, i}) => <button type="button" key={anchorOf(shot, i)} onClick={() => document.getElementById(anchorOf(shot, i))?.scrollIntoView?.({block: "center", behavior: "smooth"})}>
        {t(`第 ${shot.index + 1} 镜第 ${i + 1} 步`, `Shot ${shot.index + 1}, step ${i + 1}`)}</button>)}
    </p>}
    {shots.map(shot => <section key={shot.row.shotId} data-off={off(shot) ? "" : undefined}>
      <header>
        <strong>{t(`第 ${shot.index + 1} 镜`, `Shot ${shot.index + 1}`)}</strong>
        <label><input type="checkbox" checked={!off(shot)} disabled={disabled} onChange={event => change(shot, {off: !event.target.checked})}/>{t("播放真实截图", "Play the real screenshots")}</label>
      </header>
      {shot.row.narration && <blockquote>{shot.row.narration}</blockquote>}
      {!off(shot) && <ol>{shot.replay.steps.map((_, i) => {
        const step = stepOf(shot, i);
        return <Step key={i} step={step} number={i + 1} size={sizeOf(shot, step.image)} choices={choices}
          anchor={anchorOf(shot, i)} doubt={editable && doubts.some(entry => entry.shot === shot && entry.i === i)}
          disabled={disabled} editable={editable && images.has(step.image)} onEdit={patch => editStep(shot, i, patch)} zh={zh}/>;
      })}</ol>}
    </section>)}
    {idle.length > 0 && <div className="sr-idle">
      <b>{recorded.length ? t(`${idle.length} 个画面没有用上`, `${idle.length} ${idle.length === 1 ? "picture is" : "pictures are"} not used`)
        : t(`${idle.length} 张截图没有用上`, `${idle.length} ${idle.length === 1 ? "screenshot is" : "screenshots are"} not used`)}</b>
      <span>{t("稿子里没有讲到这些画面，所以没有硬塞进去。想用上的话，可以在上面把某一步换成它，或者在稿子里加一段讲它的话，再重新生成脚本。",
        "The script never talks about these screens, so they were left out. To use one, switch a step above to it, or add a line about it and regenerate the script.")}</span>
      <ul>{idle.map(item => <li key={item.id} title={item.name || item.page} style={{backgroundImage: `url("${preview(item.id, 320)}")`}}><i>{item.image}</i></li>)}</ul>
    </div>}
  </BoardSection>;
}
