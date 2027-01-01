import {useEffect, useState} from "react";
import {animationMessage} from "@/components/animation/messages";
import {playable} from "./RecordFilm";
import {
  Activity, ArrowDownWideNarrow, ArrowUpNarrowWide, Check, ChevronLeft, ChevronRight,
  CircleAlert, CircleCheck, CircleDashed, CirclePause, Clapperboard, Clock3, Copy, Film,
  Headphones, PenTool, Play, RefreshCw, Search, SearchX, Settings2, ShieldCheck, SlidersHorizontal, UserRound, X,
} from "lucide-react";

export const statuses = {
  running:"进行中", queued:"排队中", paused:"已暂停", waiting_input:"待确认", candidate:"候选待确认",
  completed:"已完成", succeeded:"成功", failed:"失败", interrupted:"中断", held:"待结算",
  uncertain:"结果待核对", rejected:"准入拒绝", not_submitted:"未发出", needs_timing:"时长待处理",
  superseded:"已转新版", expired:"文件已过期", discarded:"已放弃候选", cancelled:"已取消",
};
export const phases = {
  reuse:"复用已结算试听", script:"脚本", research:"调研", visual:"画面", review:"画面自查", voice:"配音",
  export:"导出", video:"普通视频", "motion-render":"合成", "motion-plan":"规划", tts:"额外配音", generate:"配图",
};
const operations = {
  productionEdit:"制作中修订", compose:"分镜与混剪", nativeBackfill:"原生补录", revision:"全片修改", shot:"局部重绘",
  revoice:"重新配音", mix:"素材混剪", restore:"恢复副本", reframe:"调整画幅", restyle:"重绘风格", arrange:"调整编排",
  track:"调整轨道", split:"拆分", merge:"合并",
};
const types = {"":"全部记录", html:"HTML 动画", illustration:"插画视频", svg:"SVG 动画", video:"普通视频"};
const tools = [
  ["limits", "并发设置", SlidersHorizontal, "查看运行中的视频步骤，调整全站与每个账号的并发上限"],
  ["readiness", "配置检查", ShieldCheck, "上线配置检查"],
  ["samples", "独立试听", Headphones, "核对独立试听"],
  ["diagnostics", "通道诊断", Activity, "查看通道诊断（默认近 7 天，最长 32 天）"],
];
const fields = {
  project:"项目名或 ID", account:"账号、邮箱或用户 ID", status:"全部状态", q:"任务 / 试听 / 请求 / 流水 ID 或结算键",
  model:"模型或通道", voice:"音色或语音通道", stage:"失败阶段", from:"起始日期", to:"结束日期",
};
const chipNames = {project:"项目", account:"账号", status:"状态", q:"编号", model:"模型或通道", voice:"音色或通道", stage:"阶段", from:"从", to:"至"};
const missing = "未记录";
export const date = v => v ? new Date(v).toLocaleString() : "—";
const shortId = id => id?.length > 13 ? id.slice(0, 5) + "…" + id.slice(-5) : id;
const pad = n => String(n).padStart(2, "0");
function runtime(seconds) {
  if (seconds == null || seconds === "" || !Number.isFinite(Number(seconds)) || seconds < 0) return "—";
  const n = Math.round(Number(seconds));
  const h = Math.floor(n / 3600);
  return (h ? pad(h) + ":" : "") + pad(Math.floor(n / 60) % 60) + ":" + pad(n % 60);
}
function timestamp(value, short = false) {
  if (!value) return "—";
  const t = new Date(value);
  const day = (short ? "" : t.getFullYear() + "-") + pad(t.getMonth() + 1) + "-" + pad(t.getDate());
  return day + " " + pad(t.getHours()) + ":" + pad(t.getMinutes());
}

export function RecordsHeader({panel, setPanel}) {
  return <header className="vr-header">
    <h1>视频生成记录</h1>
    <div className="vr-tools" role="group" aria-label="运营工具">
      {tools.map(([id, name, Icon, hint]) => <button type="button" key={id} className="vr-btn" title={hint}
        aria-expanded={panel === id} onClick={() => setPanel(panel === id ? "" : id)}>
        <Icon size={15} aria-hidden="true"/>{name}
      </button>)}
    </div>
  </header>;
}

export function ToolPanel({panel, close, children}) {
  const [,name,Icon] = tools.find(([id]) => id === panel);
  return <section aria-label={name} className="vr-panel">
    <header>
      <h2><Icon size={16} aria-hidden="true"/>{name}</h2>
      {panel === "diagnostics" && <span>默认近 7 天，最长 32 天</span>}
      <button type="button" className="vr-icon" aria-label={"收起" + name} onClick={close}><X size={16}/></button>
    </header>
    {children}
  </section>;
}

export function RecordFilters({draft, filters, set, apply, patch, reload, data}) {
  const [advanced, toggle] = useState(false);
  const items = data?.items;
  const projects = new Set(items?.map(r => r.project).filter(Boolean)).size;
  const asc = filters.order === "asc";
  const Sort = asc ? ArrowUpNarrowWide : ArrowDownWideNarrow;
  const active = Object.keys(fields).filter(k => filters[k]);
  const dirty = Object.keys(fields).some(k => (draft[k] || "") !== (filters[k] || ""));
  const chips = active.map(key => {
    const value = key === "stage" ? (phases[filters.stage] || filters.stage) + "失败" :
      key === "status" ? statuses[filters.status] || filters.status : filters[key];
    return [key, chipNames[key] + " · " + value, key === "stage" ? {stage:"",failureChannel:""} : {[key]:""}];
  });
  if (filters.since) chips.push(["since", ["诊断区间",date(filters.since) + " – " + date(filters.until),filters.failureChannel].filter(Boolean).join(" · "),
    {since:"",until:"",failureChannel:"",shortage:"",stage:""}]);
  if (filters.shortage) chips.push(["shortage","旁白缺段 · " + filters.shortage,{shortage:""}]);

  function field(key, icon) {
    const label = fields[key];
    const props = {name:key, "aria-label":label, value:draft[key] || "", onChange:e => set(key, e.target.value)};
    const options = key === "status" ? statuses : key === "stage" ? phases : null;
    const isDate = key === "from" || key === "to";
    return <label className="vr-field" key={key}>
      {icon}
      {options ? <select {...props}>
        <option value="">{label}</option>
        {Object.entries(options).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
      </select> : <input {...props} type={isDate ? "date" : "search"} maxLength={160} placeholder={isDate ? undefined : label}/>}
    </label>;
  }
  const invalidRange = draft.from && draft.to && draft.from > draft.to;
  return <>
    <div className="vr-toolbar">
      <div role="group" className="vr-types" aria-label="生成方式">
        {Object.entries(types).map(([type,name]) => <button type="button" key={type}
          aria-pressed={(filters.type || "") === type} onClick={() => patch({type})}>{name}</button>)}
      </div>
      <div className="vr-meta">
        <span aria-live="polite" title="按本页的项目编号去重，缺少编号的记录不计入项目数">
          {items && <>本页 <b>{items.length}</b> 条记录 · <b>{projects}</b> 个项目</>}
        </span>
        <button type="button" className="vr-link" title="按发起时间排序" onClick={() => patch({order:asc ? "" : "asc"})}>
          <Sort size={15} aria-hidden="true"/>{asc ? "最早在前" : "最新在前"}
        </button>
        <button type="button" className="vr-icon" aria-label="刷新记录" title="刷新记录" onClick={reload}><RefreshCw size={15}/></button>
      </div>
    </div>
    <form className="vr-filters" role="search" aria-label="查询视频" onSubmit={e => {
      e.preventDefault();
      if (invalidRange) return;
      apply(Object.fromEntries(Object.entries(draft).map(([k,v]) => [k, typeof v === "string" ? v.trim() : v])));
      reload();
    }}>
      {field("project", <Search size={16} aria-hidden="true"/>)}
      {field("account", <UserRound size={15} aria-hidden="true"/>)}
      {field("status")}
      <button type="button" className="vr-btn" aria-expanded={advanced} aria-controls="vr-advanced" onClick={() => toggle(!advanced)}>
        <Settings2 size={15} aria-hidden="true"/>{advanced ? "收起筛选" : "更多筛选"}
      </button>
      <button type="submit" className="vr-btn vr-query" disabled={!!invalidRange}>查询</button>
      <div id="vr-advanced" className="vr-advanced" hidden={!advanced}>
        {field("q")}{field("model")}{field("voice")}{field("stage")}
        {field("from", <span>从</span>)}{field("to", <span>至</span>)}
      </div>
    </form>
    {invalidRange && <p className="vr-invalid" role="alert">结束日期不能早于起始日期。</p>}
    {!!(dirty || chips.length) && <div className="vr-chips">
      {chips.map(([key,label,values]) => <button type="button" key={key} aria-label={"移除" + label} title={label} onClick={() => patch(values)}>
        <span>{label}</span><X size={13} aria-hidden="true"/>
      </button>)}
      {dirty && <span>有未查询的条件</span>}
      <button type="button" className="vr-link" onClick={() => apply({})}>清空筛选</button>
    </div>}
  </>;
}

function Status({value}) {
  let tone = "muted", Icon = CircleDashed;
  if (["completed","succeeded"].includes(value)) [tone, Icon] = ["success", CircleCheck];
  else if (["failed","rejected","interrupted"].includes(value)) [tone, Icon] = ["danger", CircleAlert];
  else if (["running","queued"].includes(value)) [tone, Icon] = ["active", value === "queued" ? Clock3 : CircleDashed];
  else if (["paused","waiting_input","candidate","needs_timing","held","uncertain"].includes(value))
    [tone, Icon] = ["waiting", value === "paused" ? CirclePause : Clock3];
  return <span className="vr-status" data-tone={tone}><Icon size={13} aria-hidden="true"/>{statuses[value] || value || missing}</span>;
}

function progressNotes(r) {
  const info = r.summary;
  const notices = [
    r.error && animationMessage(r.error,true)?.split(/[，。]/)[0],
    r.revision && "制作修订待确认",
    r.timing && ("第 " + r.timing + " 镜录音待对齐"),
    r.waived && "已放弃剩余录音",
  ].filter(Boolean);
  const shots = info?.count > 0 && `分镜 ${info.visuals}/${info.count}`;
  const speech = r.speech?.requested > 0 && `${r.speech.ready}/${r.speech.requested}`;
  const full = info?.lines > 0 && `${info.spoken}/${info.lines}`;
  const counts = shots ? [shots] : [];
  if (speech) counts.push("配音 " + speech);
  else if (info?.whole) counts.push("整轨旁白");
  else if (full && info.spoken > 0) counts.push("配音 " + full);
  const notes = [
    ...notices, shots,
    speech && "本轮配音已对齐 " + speech + " 段",
    info?.whole ? "整轨旁白" : full && "全片配音 " + full + " 段",
    info?.music != null && (info.music ? "有曲目或乐谱" : "无配乐记录"),
    r.origin && ("来自 V" + r.origin + " · " + (operations[r.operation] || r.operation || missing)),
  ].filter(Boolean);
  return {notes, counts, notice:notices[0] || (!counts.length && notes[0])};
}

function RecordRow({record:r, project, account, open, play}) {
  const Icon = r.kind === "video" ? Film : r.kind === "svg" ? PenTool : Clapperboard;
  const name = r.name || (r.project ? "项目 " + shortId(r.project) : "未命名视频");
  const {notes,counts,notice} = progressNotes(r);
  const time = r.created && r.ended ? runtime(Math.max(0, (new Date(r.ended) - new Date(r.created)) / 1000)) : null;
  const balance = [Number(r.pending) > 0 && "待结算 " + r.pending, Number(r.heldCredits) > 0 && "预留 " + r.heldCredits].filter(Boolean);
  return <tr>
    <td className="vr-project">
      <div className="vr-identity">
        <span className="vr-format"><Icon size={18} strokeWidth={1.6} aria-hidden="true"/></span>
        <div>
          {r.project ? <button type="button" className="vr-title" title={name + " · 查看本项目全部记录"} aria-label={name + " · 查看本项目全部记录"}
            onClick={() => project(r.project)}>{name}</button> : <span className="vr-title">{name}</span>}
          <div className="vr-subline">
            <span>{["video","illustration"].includes(r.kind) ? types[r.kind] : r.kind.toUpperCase()}{r.version ? " · V" + r.version : ""}</span>
            {r.owner && <button type="button" title={"查看用户 " + (r.email || r.owner) + " 的记录"} aria-label={"查看用户 " + (r.email || r.owner) + " 的记录"} onClick={() => account(r.owner)}>
              <UserRound size={12} aria-hidden="true"/><bdi>{r.email || shortId(r.owner)}</bdi>
            </button>}
          </div>
        </div>
      </div>
    </td>
    <td className="vr-progress" title={[r.error,...notes].filter(Boolean).join(" · ")}>
      <Status value={r.status}/>
      {counts.length > 0 && <small className="vr-counts">{counts.map(text => <span key={text}>{text}</span>)}</small>}
      {notice && <small>{notice}</small>}
    </td>
    <td className="vr-created" title={"发起 " + date(r.created) + " · 更新 " + date(r.updated)}>
      <time dateTime={r.created}>{timestamp(r.created)}</time>
      <small>更新 {timestamp(r.updated, true)}</small>
    </td>
    <td className="vr-duration">
      <span title={r.duration != null ? r.duration + " 秒" : missing}>{runtime(r.duration)}</span>
      <small>耗时 {time || "—"}</small>
    </td>
    <td className="vr-credits" title="已扣积分按净额统计，不含待结算和预留">
      <strong>{r.credits ?? "—"}</strong>
      {balance.length > 0 && <small>{balance.join(" · ")}</small>}
    </td>
    <td className="vr-action">
      {playable(r) && <button type="button" className="vr-link vr-play" aria-label={"播放视频 · " + name + (r.version ? " V" + r.version : "")} onClick={() => play(r)}>
        <Play size={12} aria-hidden="true"/>播放视频
      </button>}
      <button type="button" className="vr-link" aria-label={"查看明细 · " + name + (r.version ? " V" + r.version : "")} onClick={() => open(r.id)}>
        查看明细<ChevronRight size={14} aria-hidden="true"/>
      </button>
    </td>
  </tr>;
}

export function Pagination({page, more, turn, reload}) {
  return <div className="vr-pagination">
    <button type="button" className="vr-btn" disabled={page <= 1} onClick={() => turn(page - 1)}><ChevronLeft size={14} aria-hidden="true"/>上一页</button>
    <span>第 {page} 页</span>
    <button type="button" className="vr-btn" disabled={!more} onClick={() => turn(page + 1)}>下一页<ChevronRight size={14} aria-hidden="true"/></button>
    {reload && <button type="button" className="vr-icon" aria-label="刷新试听" onClick={reload}><RefreshCw size={15}/></button>}
  </div>;
}

export function RecordList({data, page, turn, apply, open, play, filtered}) {
  return <>
    {data.items.length ? <div className="vr-list">
      <table aria-label="视频生成记录">
        <thead><tr>
          <th scope="col">项目与版本</th><th scope="col">状态与进度</th><th scope="col">发起时间</th>
          <th scope="col">片长 / 耗时</th><th scope="col">已扣积分</th><th scope="col">操作</th>
        </tr></thead>
        <tbody>{data.items.map(r => <RecordRow key={r.id} record={r} project={project => apply({project})}
          account={account => apply({account})} open={open} play={play}/>)}</tbody>
      </table>
    </div> : <div className="vr-empty" role="status">
      <SearchX size={26} strokeWidth={1.5} aria-hidden="true"/>
      <p>{filtered ? "没有符合条件的视频记录" : "本页暂无视频记录"}</p>
      {filtered && <button type="button" className="vr-btn" onClick={() => apply({})}>查看全部记录</button>}
    </div>}
    {(data.items.length > 0 || page > 1) && <footer className="vr-footer">
      <p>每个版本或普通视频任务单独记录。已扣积分按净额统计，不含预留和待结算。缺失数据以“—”表示。</p>
      <Pagination page={page} more={data.more} turn={turn}/>
    </footer>}
  </>;
}

function Identifier({label, value}) {
  const [result, setResult] = useState("");
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(""), 2200);
    return () => clearTimeout(timer);
  }, [result]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult("已复制");
    } catch {
      setResult("请手动复制");
    }
  }
  return <div><dt>{label}</dt><dd>
    <code>{value || missing}</code>
    {value && <button type="button" className="vr-icon" title={"复制" + label} aria-label={"复制" + label} onClick={copy}>
      {result === "已复制" ? <Check size={14}/> : <Copy size={14}/>}
    </button>}
    <span role="status">{result}</span>
  </dd></div>;
}

export function RecordOverview({record:r, project}) {
  const seconds = r.created && r.ended ? Math.max(0, (new Date(r.ended) - new Date(r.created)) / 1000).toFixed(1) : null;
  return <section className="vr-overview" aria-label="任务概览">
    <div className="vr-overview-title">
      <h3>{r.name || "未命名视频"}</h3>
      <span>{types[r.kind] || r.kind}{r.version ? " · V" + r.version : ""}</span>
      <Status value={r.status}/>
    </div>
    <div className="vr-notes">
      {progressNotes(r).notes.map((note,i) => <span key={i}>{note}</span>)}
      {r.error && <code>{r.error}</code>}
    </div>
    {r.email && <dl className="vr-email"><Identifier label="用户邮箱" value={r.email}/></dl>}
    <dl>
      <Identifier label="任务 ID" value={r.id}/>
      <Identifier label="用户 ID" value={r.owner}/>
      <Identifier label="项目 ID" value={r.project}/>
      <div><dt>发起时间</dt><dd>{date(r.created)}</dd></div>
      <div><dt>最近更新</dt><dd>{date(r.updated)}</dd></div>
      <div><dt>片长 / 耗时</dt><dd>{r.duration != null ? r.duration + " 秒" : missing} / {seconds ? seconds + " 秒" : missing}</dd></div>
      <div><dt>模型 / 通道</dt><dd>{[r.model,r.provider].filter(Boolean).join(" / ") || missing}</dd></div>
      <div><dt>配音通道</dt><dd>{r.speech?.provider || r.voice || missing}</dd></div>
      <div><dt>用户积分</dt><dd>已扣 {r.credits ?? missing} · 待结算 {r.pending || 0} · 预留 {r.heldCredits || 0}</dd></div>
    </dl>
    {r.project && <button type="button" className="vr-link" onClick={() => project(r.project)}>查看本项目全部记录<ChevronRight size={14}/></button>}
  </section>;
}
