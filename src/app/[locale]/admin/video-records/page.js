"use client";

import {videoTrace,dispatchLabel,productionStats} from "@/lib/video/operation-trace";
import {elapsedText} from "@/components/animation/production-time";
import {videoCostCalls,videoCostReport} from "@/lib/domain/studio/video-costs";
import {Fragment, useEffect, useMemo, useRef, useState} from "react";
import {ChevronDown, LoaderCircle, X} from "lucide-react";
import {api,requestKey} from "@/lib/client-api";
import {effectiveVideoLimit, MAX_VIDEO_CONCURRENCY} from "@/lib/video/concurrency";
import toast from "react-hot-toast";
import Modal from "@/components/ui/Modal";
import {useDecision} from "@/components/animation/DirectorControls";
import {
  date, phases, statuses, Pagination, RecordFilters, RecordList, RecordOverview, RecordsHeader, ToolPanel,
} from "./RecordList";
import {FilmDialog, RecordFilmSection} from "./RecordFilm";
import "./video-records.css";

const button="vr-btn";
const elapsed=(a,b)=>a&&b?`${Math.max(0,(new Date(b)-new Date(a))/1000).toFixed(1)} s`:"—";
const missing="未记录";
function recordsUrl(filters) {
  const params=new URLSearchParams();
  for (const [k,v] of Object.entries(filters)) {
    if (!v) continue;
    if (k==="from" || k==="to") {
      const day=new Date(`${v}T00:00:00`);
      if (k==="to") day.setDate(day.getDate()+1);
      params.set(k,day.toISOString());
    } else params.set(k,String(v).trim());
  }
  return `/api/admin/video-records?${params}`;
}
function useRecords(url) {
  const [state,set]=useState(null);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    api(url,{signal:controller.signal,timeoutMs:url.includes("readiness=1")?30000:15000}).then(data=>{if(!controller.signal.aborted)set({url,attempt,data});})
      .catch(()=>{if(!controller.signal.aborted)set({url,attempt,error:true});});
    return ()=>controller.abort();
  },[url,attempt]);
  const current=state?.url===url && state.attempt===attempt ? state : null;
  const reload=()=>retry(v=>v+1);
  const loading=current?.error ?
    <div className="vr-feedback" role="alert">查询失败，请检查筛选条件或稍后重试。<button type="button" className={button} onClick={reload}>重试</button></div> :
    <div className="vr-feedback" role="status"><LoaderCircle className="vr-spinner" size={17} aria-hidden="true"/>正在查询…</div>;
  return [current?.data,loading,reload];
}
const limitsUrl = "/api/admin/video-concurrency";
const limitNames = {total:"全站总并发", perUser:"每个账号默认上限", script:"文案与分镜规划", visual:"画面生成", voice:"人声合成"};
function ConcurrencySettings() {
  const [data, loading, reload] = useRecords(limitsUrl);
  const [draft, setDraft] = useState({});
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const request = useRef(null);
  if (!data) return loading;
  const values = {...data.config, ...draft};
  const config = Object.fromEntries(Object.keys(limitNames).map(key => [key, Number(values[key])]));
  const valid = Object.values(config).every(n => Number.isInteger(n) && n >= 1 && n <= MAX_VIDEO_CONCURRENCY);
  const dirty = Object.keys(config).some(key => config[key] !== data.config[key]);
  async function save(event) {
    event.preventDefault();
    if (!data.canManage || saving || !dirty || !valid || reason.trim().length < 3) return;
    setSaving(true);
    try {
      const body = {config, reason:reason.trim()};
      const signature = JSON.stringify(body);
      if (request.current?.signature !== signature) request.current = {signature,key:requestKey()};
      await api(limitsUrl, {method:"PATCH", body, key:request.current.key});
      request.current = null;
      setDraft({});
      setReason("");
      toast.success("并发设置已保存，下次领取任务时生效");
      reload();
    } catch (error) {
      toast.error(error.status === 403 ? "只有超级管理员可以修改并发设置" : "保存失败，请检查设置后重试");
    } finally { setSaving(false); }
  }
  return <form className="vr-limits" onSubmit={save}>
    <div className="vr-limit-grid">
      {Object.entries(limitNames).map(([key,label]) => <div key={key}>
        <label htmlFor={"vr-limit-"+key}>{label}</label>
        <input id={"vr-limit-"+key} className="vr-input" type="number" step={1} required min={1} max={MAX_VIDEO_CONCURRENCY}
          value={values[key]} disabled={!data.canManage || saving}
          onChange={event => setDraft({...draft,[key]:event.target.value})}/>
        <span>{key === "perUser" ? "三类任务合计" : "全站执行中 " + data.active[key] + " / " + data.config[key]}</span>
      </div>)}
    </div>
    <p>{valid && <>按此设置，全站最多同时制作 <b>{effectiveVideoLimit(config)}</b> 个视频。</>}
      三类任务共用全站总并发，每个视频一次执行一个步骤。调低上限后，已开始的步骤会正常完成。</p>
    <p>可在「用户管理」中单独设置账号上限。所有账号仍受全站总并发和各阶段上限约束，人声合成还受语音通道上限约束。</p>
    <div className="vr-limit-actions">
      {data.canManage ? <>
        <input className="vr-input" aria-label="调整原因" placeholder="填写调整原因，至少 3 个字" required
          minLength={3} maxLength={500} disabled={saving} value={reason} onChange={event => setReason(event.target.value)}/>
        <button className="vr-btn vr-query" disabled={saving || !valid || !dirty || reason.trim().length < 3}>
          {saving ? "保存中…" : "保存设置"}
        </button>
      </> : <p>只有超级管理员可以修改设置。</p>}
      <button className="vr-btn" type="button" disabled={saving} onClick={reload}>刷新占用</button>
    </div>
    {!valid && <div role="alert">各项并发上限须为 1 至 {MAX_VIDEO_CONCURRENCY} 的整数。</div>}
  </form>;
}

function Table({columns, rows, main = columns.length}) {
  const [expanded, setExpanded] = useState(null);
  if (!rows.length) return <p className="vr-none">暂无记录</p>;
  const extra = main < columns.length;
  return <div className="vr-grid">
    <table>
      <thead><tr>
        {columns.slice(0,main).map(c => <th scope="col" key={c}>{c}</th>)}
        {extra && <th scope="col">详情</th>}
      </tr></thead>
      <tbody>{rows.map((row,i) => <Fragment key={i}>
        <tr>
          {row.slice(0,main).map((v,j) => <td key={j} data-label={columns[j]}><div>{v ?? missing}</div></td>)}
          {extra && <td className="vr-expand">
            <button type="button" className="vr-link" aria-expanded={expanded === i} onClick={() => setExpanded(expanded === i ? null : i)}>
              {expanded === i ? "收起" : "展开"}<ChevronDown size={13} aria-hidden="true"/>
            </button>
          </td>}
        </tr>
        {expanded === i && <tr className="vr-extra"><td colSpan={main + 1}>
          <dl>{columns.slice(main).map((label,j) => <div key={label}>
            <dt>{label}</dt><dd>{row[main + j] ?? missing}</dd>
          </div>)}</dl>
        </td></tr>}
      </Fragment>)}</tbody>
    </table>
  </div>;
}
const pictureRange=({firstPicture,lastPicture})=>firstPicture===lastPicture ? `第 ${firstPicture} 张` : `第 ${firstPicture}–${lastPicture} 张`;
function Trace({data}) {
  const [page,turn]=useState(1);
  const entries=useMemo(()=>videoTrace(data),[data]);
  const size=25,total=Math.max(1,Math.ceil(entries.length/size)),current=Math.min(page,total);
  const kinds={dispatch:"进入请求",response:"结果返回",operation:"制作 / 导出",job:"任务创建",reserve:"预留",attempt:"执行尝试",outcome:"任务结果",settlement:"结算记录",ledger:"账本变动"};
  return <details className="vr-fold space-y-2">
    <summary className="cursor-pointer">按时间核对制作、素材、导出和账本 · {entries.length} 个节点</summary>
    <p>仅“账本变动”代表实际资金变化。进入请求是本地提交边界，非上游成功证明；旧数据缺时间不补推。括号为所属任务或结算键。</p>
    <Table key={current} main={5} columns={["时间","节点","阶段 / 镜头","通道","状态或金额","调用 / 流水 ID","上游 ID / 错误"]} rows={entries.slice((current-1)*size,current*size).map(e=>[
      date(e.at),kinds[e.kind]+(e.attempt?` #${e.attempt}`:""),e.firstPicture ? "插画规划 · "+pictureRange(e) :
        [phases[e.stage]||e.stage,e.shots?.length?`镜 ${e.shots.join("、")}`:""].filter(Boolean).join(" · ")||"—",e.provider || e.channel,
      [({consume:"消费",refund:"冲正"})[e.status] || statuses[e.status] || e.status,e.amount].filter(v=>v!=null).join(" · ")||"—",
      <span key="trace">{e.id}{e.parent && <><br/>({e.parent})</>}</span>,[e.request,e.error].filter(Boolean).join(" · ") || "—"])}/>
    {total>1 && <div><button className={button} disabled={current<=1} onClick={()=>turn(current-1)}>上一页</button> {current} / {total} <button className={button} disabled={current>=total} onClick={()=>turn(current+1)}>下一页</button></div>}
  </details>;
}
const yuan=micros=>micros==null?"—":`¥${(micros/1e6).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:6})}`;
const costNotes={
  loading:"正在核对 New API 消费记录…",
  disabled:"尚未配置 New API 日志查询。请在服务端配置网关地址、管理员 ID 和访问令牌。",
  invalidRate:"New API 未提供有效的额度单位或人民币换算率。",
  unavailable:"本次未能读取 New API 账单，已保留可用的本地记录。",
  legacyToken:"历史调用缺少网关请求 ID。可配置专用令牌名称，按模型、时间和用量核对。",
  limited:"网关日志超过单次查询范围，仅显示已核对金额。可配置专用令牌名称缩小范围。",
  failed:"暂时无法刷新成本，以下只包含本地明细。",
};
function useVideoCosts(data) {
  const [result,setResult]=useState(null);
  useEffect(()=>{
    if (!data) return;
    const controller=new AbortController();
    api("/api/admin/video-records/costs",{method:"POST",body:{id:data.item.id},signal:controller.signal,timeoutMs:12000})
      .then(report=>{if (!controller.signal.aborted) setResult({data,report});})
      .catch(()=>{if (!controller.signal.aborted) setResult({data,failed:true});});
    return ()=>controller.abort();
  },[data]);
  return useMemo(()=>{
    if (!data) return null;
    if (result?.data===data && result.report) return result.report;
    const status=result?.data===data && result.failed?"failed":"loading";
    return videoCostReport(videoCostCalls(data.events,data.charges,data.jobs),{status},data.truncated);
  },[data,result]);
}
function CostAmount({entry,costs}) {
  const cost=costs.rows[entry.id];
  if (!cost) return "—";
  if (cost.source==="pending") return "进行中";
  if (cost.source==="unknown") return costs.status==="loading"?"核对中":"待核对";
  const label={gateway:"New API 消费",legacy:"历史匹配估算",recorded:"原记录",reference:"参考配音 · 1 元 / 分钟估算",speech:entry.model?.startsWith("cosyvoice-")?"百炼刊例价估算":"资源包估算"}[cost.source];
  return <div className="tabular-nums">
    <strong>{cost.micros==null?`US$ ${cost.usd}`:yuan(cost.micros)}</strong>
    <div className="text-secondary-text">{label}</div>
    {cost.source==="reference"?null:cost.source==="speech"?<div className="text-secondary-text">{cost.perTenThousand.toFixed(2)} 元 / 万{entry.model?.startsWith("cosyvoice-")?"计费字符":"字"}</div>:
      cost.rate?<div className="text-secondary-text">US$ {Number(cost.usd.toFixed(8))} × {cost.rate}</div>:<div>缺少换算率</div>}
  </div>;
}
function CostSummary({costs,refresh}) {
  const unknown=costs.total-costs.known-costs.pending;
  const partial=costs.truncated || costs.known<costs.total || ["loading","failed"].includes(costs.status);
  return <section className="vr-cost space-y-3 text-xs leading-5" aria-label="视频成本">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div aria-live="polite">
        <span className="text-secondary-text">{partial?"本版已知成本小计":"本版模型与配音成本合计"}</span>
        <div className="vr-amount">{yuan(costs.micros)}</div>
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        <span>已计入 {costs.known} / {costs.total} 笔{costs.pending>0 && ` · 进行中 ${costs.pending} 笔`}{unknown>0 && ` · 待核对 ${unknown} 笔`}</span>
        <button type="button" className={button} onClick={refresh} disabled={costs.status==="loading"}>刷新明细</button>
      </div>
    </div>
    {costs.groups.length>0 && <ul className="divide-y divide-divider border-y border-divider">
      {costs.groups.map((g,i)=><li key={i} className="flex items-center justify-between gap-3 py-2">
        <div className="min-w-0 break-all"><b>{g.model || g.provider || "未记录模型"}</b>
          <div className="text-secondary-text">{g.model && g.provider && `${g.provider} · `}{g.known}/{g.count} 笔{g.characters>0 && ` · ${g.characters} ${g.model?.startsWith("cosyvoice-")?"计费字符":"字"}`}</div>
        </div>
        <span className="shrink-0 font-medium tabular-nums">{g.known?yuan(g.micros):"—"}</span>
      </li>)}
    </ul>}
    <div className="text-secondary-text">
      <p>模型按 New API 消费额度折算人民币。火山配音按基础资源包估算，百炼配音按北京地域刊例价和计费字符估算。复用试听、本地导出和用户积分不计入。</p>
      {costs.legacy>0 && <p>含 {costs.legacy} 笔历史估算，按专用令牌、模型、时间和输入输出量唯一匹配，未写回账单。</p>}
      {costs.truncated && <p>记录较多，当前只统计了部分调用。</p>}
      {costNotes[costs.status] && <p role="status">{costNotes[costs.status]}</p>}
      {unknown>0 && costs.status==="ready" && <p>未匹配到消费记录的调用不计入合计，可稍后刷新核对。</p>}
    </div>
  </section>;
}
function Usage({entry:e,costs}) {
  const t=costs.rows[e.id]?.tokens;
  if (t) return <>{t.inputTokens+t.cachedInputTokens+t.outputTokens} tokens<div className="text-secondary-text">输入 {t.inputTokens} · 缓存 {t.cachedInputTokens} · 输出 {t.outputTokens}</div></>;
  if (e.stage==="export") return "MP4";
  if (e.stage==="reuse") return "复用";
  return <>{e.units!=null && `${e.units} ${e.model?.startsWith("cosyvoice-")?"计费字符":e.stage==="voice"?"字":"tokens"}`}{e.audioMs!=null && ` · ${e.audioMs/1000}s`}
    {e.billingRate!=null && <div className="text-secondary-text">{e.billingRate} 积分 / {e.billingUnit==="minutes"?"分钟":e.billingUnit==="seconds"?"10秒":e.billingUnit==="characters"?"百字":"段"}</div>}</>;
}
const strategies={illustrations:"插画规划",shared:"共享舞台",batch:"相邻镜头合绘",draw:"绘制",focus:"单镜重试",repair:"修正草稿",fresh:"清空重画",restage:"换构图重画",minimal:"最简画面重画",direct:"按已确认的脚本直接制作",
  svg_draw:"制作 SVG 动画",svg_patch:"局部修复 SVG 草稿",svg_retry:"重新提交完整 SVG",svg_redraw:"按原要求重画 SVG",svg_simple:"简化 SVG 动效重画",
  rebuild:"重组上下文，单镜绘制",compact:"精简上下文，单镜绘制",clarify:"等待用户选择",rebalance:"重新分配各段时长"};
const writingConstraints={length:"原稿超过字数上限",duration:"指定时长不足以逐字朗读",capacity:"完整朗读超过单片时长",
  tracks:"配音分段超过可用音轨数",requested:"指定时长超过单片上限",draft:"多次调整后仍超出稿件容量",invalid:"稿件多次未通过校验"};
const traceIssues={
  svg_motion:"SVG 缺少可见图形或 SMIL 动画",svg_missing:"未提交有效的 SVG 画面",
  svg_element:"SVG 含不支持的元素",svg_attribute:"SVG 属性缺失或不受支持",svg_resource:"SVG 含外部引用或不允许的样式",
  svg_viewbox:"SVG 画布范围无效",svg_duration:"SVG 动画时长无效",svg_size:"SVG 大小或复杂度超限",svg_xml:"SVG 文档格式无效",
  no_drawing:"模型未提交画面",
  arguments:"工具参数无效",truncated:"输出被截断",patch:"草稿片段未匹配",timing:"动作超出镜头时长",overlap:"动效重叠",
  duplicate_id:"画面 ID 重复",target:"动画目标无效",motion:"运动轨迹不合规",duplicate_scene:"与已有画面重复",
  label:"缺少可见标注",palette:"配色不符",audio:"配乐校验失败",art:"缺少有效插图",scope:"超出分镜范围或顺序错误",
  continuity:"背景或角色衔接失败",markup:"画面结构或样式无效",script:"脚本校验失败",validation:"内容未通过检查",
  script_length:"稿件输出达到上限",script_numbers:"稿件数字与原文未核对通过",script_evidence:"稿件要点或引用待核对",
  script_format:"写稿返回格式不完整",script_board:"分镜编号或画面说明不完整",
  board_summary:"分镜缺少画面概述",board_summary_long:"分镜画面概述长得离谱",board_animation:"分镜缺少动作说明",board_animation_long:"分镜动作说明长得离谱",
  board_handoff:"分镜缺少衔接说明",board_handoff_long:"分镜衔接说明长得离谱",board_style:"分镜缺少美术风格",board_style_long:"分镜美术风格长得离谱",
  board_order:"分镜没有从指定段落开始",
  script_paragraphs:"稿件段落、顺序或数量不符",script_duration:"稿件超出时长或配音容量",
};
function ProductionStats({events,truncated}) {
  const stats=useMemo(()=>productionStats(events),[events]);
  if (!stats) return null;
  return <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-secondary-text tabular-nums">
    <span>{truncated?"已加载":"本版已记录"} {stats.requests} 次请求</span>
    {!!stats.visual && <span>画面请求 {stats.visual} 次，{stats.saved} 次有保存</span>}
    {!!stats.recorded && <span>有调度记录 {stats.recorded} 次，请求重试 {stats.retries} 次，检查异常 {stats.checks} 次</span>}
    {stats.gap?.ms>=1000 && <span title={`${date(stats.gap.from)} – ${date(stats.gap.to)}，含审核、暂停和排队`}>
      最长请求间隔 {elapsedText(stats.gap.ms,true)}
    </span>}
  </div>;
}
const writeFaults={empty:"模型没有交出新段落",replayed:"模型只重复了已保存的段落",text:"新段落没有可用的文字",order:"新段落的编号接不上"};
const shapeLabels={paragraphs:"段落",numbered:"带编号",first:"首个编号",ideas:"要点",changes:"改动",checks:"核对",restored:"补充引用",beats:"规划要点",facts:"事实",scenes:"分镜"};
const shapeText=shape=>Object.keys(shapeLabels).filter(key=>shape[key]!=null).map(key=>shapeLabels[key]+" "+shape[key]).join("，");
const issueLabel=(issue,kind)=>kind==="svg" && issue==="scope"?"SVG 未通过完成检查":traceIssues[issue];
function AgentTrace({trace,kind}) {
  if (!trace) return missing;
  const source=({worker:"后台",fallback:"页面接管",page:"仅本页"})[trace.source];
  const calls=trace.calls || [];
  const headline=[source,trace.retry?`第 ${trace.retry} 次重试`:null,strategies[trace.strategy]].filter(Boolean).join(" · ");
  return <details className="whitespace-normal leading-5">
    <summary className="cursor-pointer">
      {headline}
      {trace.issue && <span className="block text-danger">{writingConstraints[trace.constraint] ||
        (trace.issues?.length?trace.issues.map(code=>issueLabel(code,kind)).filter(Boolean).join("；"):issueLabel(trace.issue,kind))}</span>}
      {trace.fault && <span className="block text-danger">{writeFaults[trace.fault]}</span>}
      {trace.next && <span className="block text-secondary-text">下一步 · {strategies[trace.next]}</span>}
    </summary>
    <div className="text-secondary-text">
      距上次更新 {(trace.waitMs/1000).toFixed(1)} 秒
      {trace.strategy==="illustrations" && trace.planned!=null && <div>本次规划 {trace.planned} 张插画</div>}
      {!!trace.targets?.length && <div>目标镜头 {trace.targets.join("、")}</div>}
      {trace.context && <div>{kind==="svg"?"已准备 SVG 绘制信息":"已读取衔接参考"}</div>}
      {!!trace.stalled && <div>连续未保存新成果 {trace.stalled} 轮</div>}
      {trace.noCharge && <div>本次未扣用户积分</div>}
      {trace.shape && !!shapeText(trace.shape) && <div>模型本次交回：{shapeText(trace.shape)}</div>}
      {trace.extended && <div>稿件超出所选时长，已按实际需要延长</div>}
    </div>
    <ol>{calls.map((call,i)=><li key={i}>
      <code>{call.name}</code>{call.shot?` · 镜 ${call.shot}`:""}
      {call.skipped?" · 跳过":call.issue?` · ${issueLabel(call.issue,kind)}`:""}
    </li>)}</ol>
  </details>;
}

function InputText({label,text,name}) {
  const [result,setResult]=useState("");
  if (!text) return null;
  async function copy() {
    try {await navigator.clipboard.writeText(text);setResult("已复制");}
    catch {setResult("请选中原文复制");}
  }
  return <section className="vr-source">
    <div><strong>{label}</strong>{name && <span>{name}</span>}<span>{text.length.toLocaleString("zh-CN")} 字符</span>
      <button className="vr-link" type="button" aria-label={"复制"+label} onClick={copy}>复制</button>
      <span role="status">{result}</span></div>
    <pre tabIndex={0} aria-label={label}>{text}</pre>
  </section>;
}

function OriginalInput({input,version}) {
  const timing=input?.flexible ? "自动时长" : input?.seconds ? `指定 ${input.seconds} 秒` : "";
  const history=input?.origin==="history";
  return <details className="vr-fold vr-original">
    <summary>原始输入{version>1 && " · 项目首版"}{timing && " · "+timing}{!input && " · 未留存"}</summary>
    {!input ? <p>没有可核实的原始输入。</p> : <>
      {history && <p>仅找到历史会话首条消息，可能与最初提交的内容不同。</p>}
      <InputText label={history?"历史首条消息":input.manuscript?"创作要求":"提交原文"} text={input.prompt}/>
      <InputText label="视频原稿" text={input.manuscript} name={input.name}/>
    </>}
  </details>;
}

// Why a film could not be restarted for its owner, in the operator's words.
const refused={INSUFFICIENT_CREDITS:"用户可用积分不足，充值后再拉起。",ANIMATION_VOICE_LONG:"配音超出镜头时长，需要用户本人选择处理方式。",
  ANIMATION_EDIT_PENDING:"有一项修改在等用户本人确认。",ANIMATION_REVISION_STALE:"这不是项目的当前版本，或没有可补画的镜头。",
  ANIMATION_RUN_BUSY:"任务状态已变化或正在处理，请刷新后核对。",ANIMATION_NOT_CONFIGURED:"任务所用的模型通道未启用。",
  ANIMATION_BACKGROUND_OFFLINE:"后台制作已关闭。",ANIMATION_RUN_NOT_FOUND:"找不到这个任务。"};

function RecordDetails({id,close,project,changed,lookupSample}) {
  const [ask,dialog]=useDecision(true);
  const [reason,setReason]=useState(""),[working,setWorking]=useState(false),[result,notify]=useState("");
  const [data,loading,refresh]=useRecords(recordsUrl({detail:id}));
  const costs=useVideoCosts(data);
  const r=data?.item;
  async function act(action,entry) {
    if (working || !reason.trim() || !data?.canManage) return;
    const label=action==="resume"?`代账号 ${r.owner} 继续制作 V${r.version}？将按当前报价继续，费用从该用户积分扣除。`:action==="refund"?`向账号 ${r.owner} 原路退回 ${entry.creditsCharged} 积分？原结算记录保留。`:`重新排队导出 V${r.version}？不重做镜头或配音，不扣用户积分。`;
    if (!await ask(`${label}\n任务 ${r.id}\n原因：${reason.trim()}`,"确认运营操作","确认执行")) return;
    setWorking(true);notify("");
    try {
      const done=await api("/api/admin/video-records",{method:"POST",key:requestKey(),body:{id:entry.id,runId:id,reason:reason.trim(),action,confirm:true}});
      notify(action!=="resume"?"操作已记录。请核对下方记录。":done?.did?.includes("fillShots")?"已开新版本补画剩余镜头。请回到列表查看最新版本。":"已拉起，后台会接手制作。");
      setReason("");refresh();changed();
    } catch (error) {
      if (action==="resume") {notify(refused[error?.code] || `未能拉起（${error?.code || "未知错误"}）。请刷新后核对任务状态。`);refresh();}
      else notify("操作未确认。请刷新并核对原记录、账单和导出服务状态。请勿重复提交。");
    }
    finally {setWorking(false);}
  }
  const eligible=data?.canManage && !working && reason.trim().length>=3;
  const lastExport=data?.events.findLast(e=>e.stage==="export");
  return <Modal label="制作明细" onClose={close} className="vr-dialog">
    {dialog}
    <header className="vr-dialog-head">
      <h2 tabIndex={-1}>制作明细</h2>
      <button type="button" className="vr-icon" aria-label="关闭" onClick={close}><X size={18}/></button>
    </header>
    <div className="vr-dialog-content">
    {!r?loading:<>
      <RecordOverview record={r} project={project}/>
      <RecordFilmSection record={r}/>
      <OriginalInput input={data.originalInput} version={r.version}/>
      <CostSummary costs={costs} refresh={refresh}/>
      {r.kind!=="video" && <p className="text-xs">本版有提交时间记录的模型请求 {dispatchLabel(r)??missing} · 结算步骤 {r.calls} · 导出记录 {r.exports} · MP4 已扣 {r.exportCredits || 0} 积分{r.origin && !r.credits?" · 此版净扣费为零，不代表没有继承素材或执行过操作。":""}</p>}
      <Trace key={r.id} data={data}/>
      {data.truncated && <p role="alert">明细较多，仅展示部分记录，请勿按可见行推算总费用。</p>}
      {data.canManage && r.kind!=="video" && <details className="vr-fold space-y-2">
        <summary>运营操作 · 需填写原因并二次确认</summary>
        <input value={reason} onChange={e=>setReason(e.target.value)} maxLength={500} className="vr-input" aria-label="原因或工单号" placeholder="原因或工单号（至少 3 个字符）"/>
        {lastExport?.status==="failed" && <button type="button" disabled={!eligible} className={button} onClick={()=>act("retryExport",lastExport)}>重试最后一次失败导出</button>}
        {["paused","held","failed"].includes(r.status) && <button type="button" disabled={!eligible} className={button} onClick={()=>act("resume",{id})}>拉起任务（代用户继续制作）</button>}
        <p>可在下方结算表按原积分批次退回单笔费用。运行中版本和缺少原批次的历史记录不可操作。拉起任务会代用户接受当前报价并继续制作，费用从该用户积分扣除；配音超长、待确认的修改这类需要用户本人选择的情况不代办。</p>
      </details>}
      {result && <p role="status">{result}</p>}
      <h3>制作步骤及导出</h3>
      <ProductionStats events={data.events} truncated={data.truncated}/>
      <Table main={7} columns={["阶段","镜头","成本（元）","用量","模型 / 通道","状态","耗时","调度与工具","时间","音色","保存","用户积分","失败原因","本地调用 ID","网关请求 ID","上游 ID","复用试听 ID"]} rows={data.events.map(e=>[
        e.agentTrace?.strategy==="illustrations" ? "插画规划" : phases[e.stage]||e.stage,
        e.agentTrace?.firstPicture ? pictureRange(e.agentTrace) : e.shots?.length?e.shots.join("、"):e.shot,
        <CostAmount key="cost" entry={e} costs={costs}/>,<Usage key="usage" entry={e} costs={costs}/>,
        <div key="model">{e.model || missing}<div className="text-secondary-text">{e.provider}</div></div>,
        <div key="status">{statuses[e.status]||e.status}{e.errorCode && <div className="text-danger break-all">{e.errorCode}</div>}
          {e.agentTrace?.issue && <div className="text-danger">{issueLabel(e.agentTrace.issue,r.kind)}</div>}</div>,
        elapsed(e.submittedAt || e.createdAt,e.respondedAt || e.endedAt),<AgentTrace key="agent" kind={r.kind} trace={e.agentTrace}/>,date(e.createdAt),e.voice,
        e.saved?"是":"否",e.credits,e.errorCode||"—",e.id,e.gatewayRequestId,e.requestId,
        e.auditionId?<button key="audition" type="button" className="text-primary" onClick={()=>lookupSample(e.auditionId)}>{e.auditionId} · 查原流水</button>:"—"])}/>
      <h3>视频及关联素材任务</h3>
      <Table main={6} columns={["类型","成本（元）","模型","通道","状态","创建","任务 ID / 原任务","预留或权益","错误"]} rows={data.jobs.map(j=>[
        phases[j.tool]||j.tool,<CostAmount key="cost" entry={j} costs={costs}/>,j.model,j.provider,statuses[j.status]||j.status,
        date(j.createTime),[j.id,j.retryOfId].filter(Boolean).join(" / "),j.holdState?`${j.holdAmount} · ${j.holdChannel} · ${j.holdState}`:missing,j.errorCode||"—"])}/>
      <Table columns={["尝试时间","任务 ID","通道","请求 ID","状态","耗时","错误"]} rows={data.attempts.map(a=>[date(a.startedAt),a.tryOnId,a.provider,a.requestId,a.state,elapsed(a.startedAt,a.endedAt),a.errorCode||"—"])}/>
      <h3>动画调用结算</h3>
      <Table columns={["时间","通道","输入","缓存","输出","扣费积分","结算键","冲正"]} rows={data.charges.map(c=>[date(c.createdAt),c.channelName,c.inputTokens,c.cachedInputTokens,c.outputTokens,c.creditsCharged,c.idempotencyKey,c.refundedAt?`已退回 · ${date(c.refundedAt)}`:c.reversible && data.canManage && r.status!=="running"?<button type="button" key="refund" className={button} disabled={!eligible} onClick={()=>act("refund",c)}>退回本笔</button>:"—"])}/>
      <h3>积分与冲正流水</h3>
      <Table columns={["时间","流水 ID","任务 ID","类型","渠道","变动"]} rows={data.transactions.map(x=>[date(x.createdAt),x.id,x.tryOnId||id,x.type,x.channel,x.amount])}/>
    </>}
    </div>
  </Modal>;
}
function Diagnostics({filters,apply}) {
  const [report,loading]=useRecords(recordsUrl({...filters,metrics:1}));
  if (!report) return loading;
  const windowed={...filters,since:report.since,until:report.until};
  return <section className="space-y-3">
    <p className="text-xs text-secondary-text">按任务发起时间：{date(report.since)} – {date(report.until)}。按阶段统计已结束调用成功率，旧版缺失步骤不计。耗时为首次成功步骤平均秒数；成本仅累计已记录项，非供应商账单。点击失败数查看相关任务。缺段率按有申请记录的暂停、待结算与终态版本统计，含已放弃和待对齐片段，按最后申请通道归属，不等同于接口失败率。</p>
    <Table main={8} columns={["通道","阶段","项目 / 版本","调用","成功率","失败","重试 / 占比","缺段 / 申请","首段耗时","成本 USD / 有报价数"]} rows={report.rows.map(r=>[
      r.provider,phases[r.stage]||r.stage,`${r.projects} / ${r.versions}`,r.attempts,r.succeeded+r.failed?`${(r.succeeded*100/(r.succeeded+r.failed)).toFixed(1)}%`:"—",
      r.failed?<button type="button" className="text-primary" key="drill" onClick={()=>apply({...windowed,failureChannel:r.provider||"",stage:r.stage})}>{r.failed}</button>:0,
      r.attempts?`${r.retries} / ${(100*r.retries/r.attempts).toFixed(1)}%`:missing,
      r.requested?<button type="button" key="shortage" className="text-primary" disabled={!r.missing} onClick={()=>apply({...windowed,shortage:r.provider})}>{r.missing}/{r.requested} · {(100*r.missing/r.requested).toFixed(1)}%</button>:missing,
      r.seconds==null?missing:r.seconds.toFixed(2),r.cost==null?missing:`${r.cost.toFixed(5)} / ${r.priced}`])}/>
  </section>;
}
function Readiness() {
  const [r,loading,refresh]=useRecords(recordsUrl({readiness:1}));
  if (!r) return loading;
  const node=(label,state)=>[label,({ready:"协议就绪",missing:"未配置",offline:"未连通",outdated:"协议不匹配",busy:"在线 · 繁忙"})[state] || "未知",["ready","busy"].includes(state)];
  const speech=(title,info)=>{
    const label=({external:"豆包样音可读 · 未实时合成",sample_unavailable:"审核样音缺失或损坏",changed:"配置已失效",missing:"无可用的全量默认音色"})[info?.status];
    return [title,[info?.name,label,info?.hashed===true?"摘要一致":info?.hashed===false?"旧样音无摘要":null].filter(Boolean).join(" · "),info?.status==="external" && info.hashed];
  };
  const checks=[
    ["默认导演",r.director,!!r.director],
    speech("中文默认旁白",r.voice),speech("英文默认旁白",r.english),
    node("媒体检测",r.inspection),node("私有听辨（可选）",r.review),
    ["后台制作心跳",r.background?"收到":"未收到",r.background],node("渲染节点",r.render),
    ["异步导出心跳",r.queue?"收到":"未收到",r.queue],["审核并上架",`${r.films}/${r.recipes}`,r.films===r.recipes],
    ["快速上手分类",`${r.starters}/6`,r.starters===6],["作品墙",`${r.wall} 部`,r.wall>=4],
  ];
  return <section className="space-y-3 text-xs">
    <div className="vr-checks">{checks.map(([key,label,ready])=><div key={key} data-ready={!!ready}>
      <span className="block text-secondary-text">{key}</span><strong className={ready?"text-primary-text":"text-primary"}>{label || "未配置或无可用项"}</strong>
    </div>)}</div>
    <p>{date(r.checkedAt)} · 检查服务协议、平台默认样音文件、审核记录与心跳，排除部分灰度与当日已满额的音色。不发起合成、不消耗积分，不代替普通账号实际生成和导出验收。</p>
    <button className={button} onClick={refresh}>刷新检查</button>
  </section>;
}
function SampleRecords({filters,lookupSample}) {
  const [page,turn]=useState(1);
  const [report,loading,reload]=useRecords(recordsUrl({...filters,page,samples:1}));
  if (!report) return loading;
  return <section className="space-y-3">
    <p className="text-xs text-secondary-text">只列独立试听（不计入项目与成片数量）。沿用账号、任务或流水 ID、通道、音色、日期和状态筛选。待取回的金额尚未扣款。结果待核对时请查通道回执，不代用户重发。</p>
    <Table main={5} columns={["时间","账号 / ID","试听 / 请求 ID","通道 / 模型 / 音色","状态 / 错误","提交时间","文稿 / 实际时长","计价方式","实际扣费 / 待取回","流水","成本 USD","直接复用版本"]} rows={report.items.map(r=>[
      date(r.createdAt),<div key="owner">{r.email && <div>{r.email}</div>}<span className="text-secondary-text">{r.userId}</span></div>,<span key="id">{r.id}<br/>{r.requestId}</span>,`${r.provider} / ${r.model || missing} / ${r.voice}`,[statuses[r.status]||r.status,r.errorCode].filter(Boolean).join(" · "),
      r.submittedAt?date(r.submittedAt):missing,`${r.characters??missing} 字 / ${r.audioMs==null?missing:`${(r.audioMs/1000).toFixed(3)}s`}`,
      r.billingUnit==="tokens"?"按 token":r.billingUnit?`${r.billingRate??missing} 积分 / ${{characters:"100 字",seconds:"10 秒",minutes:"分钟",clip:"段"}[r.billingUnit]||r.billingUnit}`:missing,
      `${r.amount!=null?-r.amount:r.credits===0?0:missing} / ${r.status==="held"?r.credits:0}`,r.transaction,r.costUsd??missing,r.reusedVersions?<button type="button" className="text-primary" key="uses" onClick={()=>lookupSample(r.id)}>{r.reusedVersions} 个版本 · 查看</button>:0])}/>
    <Pagination page={page} more={report.more} turn={turn} reload={reload}/>
  </section>;
}
export default function VideoRecords() {
  const [panel, setPanel] = useState("");
  const [draft, edit] = useState({}), [filters, search] = useState({page:1}), [detail, open] = useState(null);
  const [film, play] = useState(null);
  const [data, loading, reload] = useRecords(recordsUrl(filters));
  const top = useRef(null);
  const set = (key, value) => edit(prior => ({
    ...prior,
    ...(["from","to"].includes(key) ? {since:"", until:""} : {}),
    ...(key === "stage" ? {failureChannel:""} : {}),
    [key]:value,
  }));
  const apply = values => {
    edit(values);
    search({...values, page:1});
    open(null);
    top.current?.scrollIntoView?.({block:"start"});
  };
  // Switching type, order or removing a chip should not submit half-typed search fields.
  const patch = values => {
    edit(prior => ({...prior, ...values}));
    search(prior => ({...prior, ...values, page:1}));
  };
  const lookupSample = id => {
    apply({q:id});
    setPanel("samples");
  };
  const turn = page => {
    search({...filters, page});
    top.current?.scrollIntoView?.({block:"start"});
  };
  const filtered = Object.keys(filters).some(k => !["page","order"].includes(k) && filters[k]);
  return <div className="vr-page" ref={top}>
    <RecordsHeader panel={panel} setPanel={setPanel}/>
    <RecordFilters draft={draft} filters={filters} set={set} apply={apply} patch={patch} reload={reload} data={data}/>
    {panel && <ToolPanel panel={panel} close={() => setPanel("")}>
      {panel === "limits" && <ConcurrencySettings/>}
      {panel === "readiness" && <Readiness/>}
      {panel === "samples" && <SampleRecords key={JSON.stringify(filters)} filters={filters} lookupSample={lookupSample}/>}
      {panel === "diagnostics" && <Diagnostics filters={filters} apply={values => {setPanel("");apply(values);}}/>}
    </ToolPanel>}
    {data ? <RecordList data={data} page={filters.page} turn={turn} apply={apply} filtered={filtered} open={open} play={play}/> : loading}
    {film && <FilmDialog record={film} close={() => play(null)}/>}
    {detail && <RecordDetails lookupSample={lookupSample} changed={reload} id={detail} close={() => open(null)} project={project => apply({project})}/>}
  </div>;
}
