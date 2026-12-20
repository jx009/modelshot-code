"use client";

import {videoTrace,dispatchLabel,productionStats} from "@/lib/video/operation-trace";
import {elapsedText} from "@/components/animation/production-time";
import {videoCostCalls,videoCostReport} from "@/lib/domain/studio/video-costs";
import {useEffect,useMemo,useState} from "react";
import {api,requestKey} from "@/lib/client-api";
import Modal from "@/components/ui/Modal";
import {Choice,useDecision} from "@/components/animation/DirectorControls";

const statuses={uncertain:"结果待核对",rejected:"准入拒绝",not_submitted:"未发出",needs_timing:"时长待处理",superseded:"已转新版",expired:"文件已过期",candidate:"候选待确认",discarded:"已放弃候选",running:"进行中",paused:"已暂停",waiting_input:"待确认",completed:"已完成",succeeded:"成功",failed:"失败",held:"待结算",queued:"排队中",cancelled:"已取消",interrupted:"中断"};
const phases={reuse:"复用已结算试听",script:"脚本",research:"调研",visual:"画面",review:"画面自查",voice:"配音",export:"导出",video:"普通视频","motion-render":"合成","motion-plan":"规划",tts:"额外配音",generate:"配图"};
const field="rounded-lg border border-divider px-3 py-2 text-xs text-primary-text bg-bg-page min-w-0";
const button="rounded-lg border border-divider px-3 py-2 text-xs disabled:opacity-40";
const date=v=>v?new Date(v).toLocaleString():"—";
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
  return [current?.data,current?.error ? <button className={button} onClick={()=>retry(v=>v+1)}>查询失败，重试</button> : <p role="status">查询中…</p>,()=>retry(v=>v+1)];
}
function Table({columns,rows}) {
  if (!rows.length) return <p className="text-xs text-secondary-text">暂无记录</p>;
  return <div className="overflow-auto rounded-xl border border-divider"><table className="w-full text-left text-xs whitespace-nowrap">
    <thead className="bg-bg-page text-secondary-text"><tr>{columns.map(c=><th className="p-3" key={c}>{c}</th>)}</tr></thead>
    <tbody>{rows.map((row,i)=><tr className="border-t border-divider" key={i}>{row.map((v,j)=><td key={j} className="p-3 align-top">{v??missing}</td>)}</tr>)}</tbody>
  </table></div>;
}
function Progress({record:r}) {
  const info=r.summary;
  return <>{statuses[r.status] || r.status}{r.error && <div className="text-danger">{r.error}</div>}
    {r.origin && <div>来自 V{r.origin} · {({productionEdit:"制作中修订",compose:"分镜与混剪",nativeBackfill:"原生补录",revision:"全片修改",shot:"局部重绘",revoice:"重新配音",mix:"素材混剪",restore:"恢复副本",reframe:"调整画幅",restyle:"重绘风格",arrange:"调整编排",track:"调整轨道",split:"拆分",merge:"合并"})[r.operation] || r.operation || missing}</div>}
    {r.revision && <div>制作修订待确认</div>}
    {r.timing && <div>第 {r.timing} 镜录音待对齐</div>}
    {r.waived && <div>已主动放弃剩余录音</div>}
    {r.speech && <div>本轮申请 {r.speech.requested} 段，已对齐 {r.speech.ready} 段 · {r.speech.provider}</div>}
    {info && <div>画面 {info.visuals}/{info.count} · {info.whole?"整轨旁白":`配音 ${info.spoken}/${info.lines}`} · {info.music?"有曲目或乐谱":"无配乐记录"}</div>}</>;
}
function Trace({data}) {
  const [page,turn]=useState(1);
  const entries=useMemo(()=>videoTrace(data),[data]);
  const size=25,total=Math.max(1,Math.ceil(entries.length/size)),current=Math.min(page,total);
  const kinds={dispatch:"进入请求",response:"结果返回",operation:"制作 / 导出",job:"任务创建",reserve:"预留",attempt:"执行尝试",outcome:"任务结果",settlement:"结算记录",ledger:"账本变动"};
  return <details className="rounded-xl border border-divider p-3 space-y-2 text-xs">
    <summary className="cursor-pointer">按时间核对制作、素材、导出和账本 · {entries.length} 个节点</summary>
    <p>仅“账本变动”代表实际资金变化。进入请求是本地提交边界，非上游成功证明；旧数据缺时间不补推。括号为所属任务或结算键。</p>
    <Table columns={["时间","节点","阶段 / 镜头","通道","状态或金额","调用 / 流水 ID","上游 ID / 错误"]} rows={entries.slice((current-1)*size,current*size).map(e=>[
      date(e.at),kinds[e.kind]+(e.attempt?` #${e.attempt}`:""),[phases[e.stage]||e.stage,e.shots?.length?`镜 ${e.shots.join("、")}`:""].filter(Boolean).join(" · ")||"—",e.provider || e.channel,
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
  return <section className="rounded-xl border border-divider bg-bg-page p-4 space-y-3 text-xs leading-5" aria-label="视频成本">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div aria-live="polite">
        <span className="text-secondary-text">{partial?"本版已知成本小计":"本版模型与配音成本合计"}</span>
        <div className="text-xl font-semibold tabular-nums">{yuan(costs.micros)}</div>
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
const strategies={shared:"共享舞台",batch:"相邻镜头合绘",draw:"绘制",focus:"单镜重试",repair:"修正草稿",direct:"按已确认的脚本直接制作"};
const traceIssues={
  no_drawing:"模型未提交画面",
  arguments:"工具参数无效",truncated:"输出被截断",patch:"草稿片段未匹配",timing:"动作超出镜头时长",overlap:"动效重叠",
  duplicate_id:"画面 ID 重复",target:"动画目标无效",motion:"运动轨迹不合规",duplicate_scene:"与已有画面重复",
  label:"缺少可见标注",palette:"配色不符",audio:"配乐校验失败",art:"缺少有效插图",scope:"超出分镜范围或顺序错误",
  continuity:"背景或角色衔接失败",markup:"画面结构或样式无效",script:"脚本校验失败",validation:"内容未通过检查",
  script_length:"稿件输出达到上限",script_numbers:"稿件数字与原文未核对通过",script_evidence:"稿件要点或引用待核对",
  script_format:"写稿返回格式不完整",script_board:"分镜编号或画面说明不完整",
  script_paragraphs:"稿件段落、顺序或数量不符",script_duration:"稿件超出时长或配音容量",
};
function ProductionStats({events,truncated}) {
  const stats=useMemo(()=>productionStats(events),[events]);
  if (!stats) return null;
  return <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-secondary-text tabular-nums">
    <span>{truncated?"已加载":"本版已记录"} {stats.requests} 次请求</span>
    {!!stats.visual && <span>画面请求 {stats.visual} 次，{stats.saved} 次有保存</span>}
    {!!stats.recorded && <span>有调度记录 {stats.recorded} 次，自动重试 {stats.retries} 次，检查异常 {stats.checks} 次</span>}
    {stats.gap?.ms>=1000 && <span title={`${date(stats.gap.from)} – ${date(stats.gap.to)}，含审核、暂停和排队`}>
      最长请求间隔 {elapsedText(stats.gap.ms,true)}
    </span>}
  </div>;
}
function AgentTrace({trace}) {
  if (!trace) return missing;
  const source=({worker:"后台",fallback:"页面接管",page:"仅本页"})[trace.source];
  const calls=trace.calls || [];
  const headline=[source,trace.retry?`第 ${trace.retry} 次重试`:null,strategies[trace.strategy]].filter(Boolean).join(" · ");
  return <details className="min-w-40 max-w-72 whitespace-normal leading-5">
    <summary className="cursor-pointer">
      {headline}
      {trace.issue && <span className="block text-danger">{traceIssues[trace.issue]}</span>}
      {trace.next && <span className="block text-secondary-text">下一步 · {strategies[trace.next]}</span>}
    </summary>
    <div className="text-secondary-text">
      距上次更新 {(trace.waitMs/1000).toFixed(1)} 秒
      {!!trace.targets?.length && <div>目标镜头 {trace.targets.join("、")}</div>}
      {trace.context && <div>已读取衔接参考</div>}
      {!!trace.stalled && <div>连续未保存新成果 {trace.stalled} 轮</div>}
      {trace.noCharge && <div>本次未扣用户积分</div>}
    </div>
    <ol>{calls.map((call,i)=><li key={i}>
      <code>{call.name}</code>{call.shot?` · 镜 ${call.shot}`:""}
      {call.skipped?" · 跳过":call.issue?` · ${traceIssues[call.issue]}`:""}
    </li>)}</ol>
  </details>;
}

function RecordDetails({id,close,project,changed,lookupSample}) {
  const [ask,dialog]=useDecision(true);
  const [reason,setReason]=useState(""),[working,setWorking]=useState(false),[result,notify]=useState("");
  const [data,loading,refresh]=useRecords(recordsUrl({detail:id}));
  const costs=useVideoCosts(data);
  const r=data?.item;
  async function act(action,entry) {
    if (working || !reason.trim() || !data?.canManage) return;
    const label=action==="refund"?`向账号 ${r.owner} 原路退回 ${entry.creditsCharged} 积分？原结算记录保留。`:`重新排队导出 V${r.version}？不重做镜头或配音，不扣用户积分。`;
    if (!await ask(`${label}\n任务 ${r.id}\n原因：${reason.trim()}`,"确认运营操作","确认执行")) return;
    setWorking(true);notify("");
    try {
      await api("/api/admin/video-records",{method:"POST",key:requestKey(),body:{id:entry.id,runId:id,reason:reason.trim(),action,confirm:true}});
      notify("操作已记录。请核对下方记录。");setReason("");refresh();changed();
    } catch {notify("操作未确认。请刷新并核对原记录、账单和导出服务状态。请勿重复提交。");}
    finally {setWorking(false);}
  }
  const eligible=data?.canManage && !working && reason.trim().length>=3;
  const lastExport=data?.events.findLast(e=>e.stage==="export");
  return <Modal label="制作明细" onClose={close} className="fixed inset-0 m-auto w-[min(1100px,95vw)] max-h-[88dvh] overflow-auto rounded-2xl border border-divider p-5 bg-bg-card text-primary-text space-y-4">
    {dialog}
    <header className="flex items-center justify-between"><h2 className="font-bold">制作明细</h2><button className={button} onClick={close}>关闭</button></header>
    {!r?loading:<>
      <CostSummary costs={costs} refresh={refresh}/>
      <div className="text-xs break-all leading-6">任务 {r.id} · 账号 {r.owner}<br/>项目 {r.project??missing} {r.version && `· V${r.version}`}　{r.project && <button className="text-primary" onClick={()=>project(r.project)}>查看本项目全部记录</button>}<br/>
        <Progress record={r}/><div>用户积分 · 已扣 {r.credits??missing} · 待结算 {r.pending||0} · 预留 {r.heldCredits||0}</div></div>
      {r.kind!=="video" && <p className="text-xs">本版有提交时间记录的模型请求 {dispatchLabel(r)??missing} · 结算步骤 {r.calls} · 导出记录 {r.exports} · MP4 已扣 {r.exportCredits || 0} 积分{r.origin && !r.credits?" · 此版净扣费为零，不代表没有继承素材或执行过操作。":""}</p>}
      <Trace key={r.id} data={data}/>
      {data.truncated && <p role="alert">明细较多，仅展示部分记录，请勿按可见行推算总费用。</p>}
      {data.canManage && r.kind!=="video" && <details className="border border-divider rounded-xl p-3 text-xs space-y-2">
        <summary>运营操作 · 需填写原因并二次确认</summary>
        <input value={reason} onChange={e=>setReason(e.target.value)} maxLength={500} className={`${field} w-full`} placeholder="原因或工单号（至少 3 个字符）"/>
        {lastExport?.status==="failed" && <button type="button" disabled={!eligible} className={button} onClick={()=>act("retryExport",lastExport)}>重试最后一次失败导出</button>}
        <p>可在下方结算表按原积分批次退回单笔费用。运行中版本和缺少原批次的历史记录不可操作。不代用户重新发起付费调用。</p>
      </details>}
      {result && <p role="status">{result}</p>}
      <h3>制作步骤及导出</h3>
      <ProductionStats events={data.events} truncated={data.truncated}/>
      <Table columns={["阶段","镜头","成本（元）","用量","模型 / 通道","状态","耗时","调度与工具","时间","音色","保存","用户积分","失败原因","本地调用 ID","网关请求 ID","上游 ID","复用试听 ID"]} rows={data.events.map(e=>[
        phases[e.stage]||e.stage,e.shots?.length?e.shots.join("、"):e.shot,
        <CostAmount key="cost" entry={e} costs={costs}/>,<Usage key="usage" entry={e} costs={costs}/>,
        <div key="model">{e.model || missing}<div className="text-secondary-text">{e.provider}</div></div>,
        statuses[e.status]||e.status,elapsed(e.submittedAt || e.createdAt,e.respondedAt || e.endedAt),<AgentTrace key="agent" trace={e.agentTrace}/>,date(e.createdAt),e.voice,
        e.saved?"是":"否",e.credits,e.errorCode||"—",e.id,e.gatewayRequestId,e.requestId,
        e.auditionId?<button key="audition" type="button" className="text-primary" onClick={()=>lookupSample(e.auditionId)}>{e.auditionId} · 查原流水</button>:"—"])}/>
      <h3>视频及关联素材任务</h3>
      <Table columns={["类型","成本（元）","模型","通道","状态","创建","任务 ID / 原任务","预留或权益","错误"]} rows={data.jobs.map(j=>[
        phases[j.tool]||j.tool,<CostAmount key="cost" entry={j} costs={costs}/>,j.model,j.provider,statuses[j.status]||j.status,
        date(j.createTime),[j.id,j.retryOfId].filter(Boolean).join(" / "),j.holdState?`${j.holdAmount} · ${j.holdChannel} · ${j.holdState}`:missing,j.errorCode||"—"])}/>
      <Table columns={["尝试时间","任务 ID","通道","请求 ID","状态","耗时","错误"]} rows={data.attempts.map(a=>[date(a.startedAt),a.tryOnId,a.provider,a.requestId,a.state,elapsed(a.startedAt,a.endedAt),a.errorCode||"—"])}/>
      <h3>动画调用结算</h3>
      <Table columns={["时间","通道","输入","缓存","输出","扣费积分","结算键","冲正"]} rows={data.charges.map(c=>[date(c.createdAt),c.channelName,c.inputTokens,c.cachedInputTokens,c.outputTokens,c.creditsCharged,c.idempotencyKey,c.refundedAt?`已退回 · ${date(c.refundedAt)}`:c.reversible && data.canManage && r.status!=="running"?<button type="button" key="refund" className={button} disabled={!eligible} onClick={()=>act("refund",c)}>退回本笔</button>:"—"])}/>
      <h3>积分与冲正流水</h3>
      <Table columns={["时间","流水 ID","任务 ID","类型","渠道","变动"]} rows={data.transactions.map(x=>[date(x.createdAt),x.id,x.tryOnId||id,x.type,x.channel,x.amount])}/>
    </>}
  </Modal>;
}
function Diagnostics({filters,apply}) {
  const [report,loading]=useRecords(recordsUrl({...filters,metrics:1}));
  if (!report) return loading;
  const windowed={...filters,since:report.since,until:report.until};
  return <section className="space-y-3">
    <p className="text-xs text-secondary-text">按任务发起时间：{date(report.since)} – {date(report.until)}。按阶段统计已结束调用成功率，旧版缺失步骤不计。耗时为首次成功步骤平均秒数；成本仅累计已记录项，非供应商账单。点击失败数查看相关任务。缺段率按有申请记录的暂停、待结算与终态版本统计，含已放弃和待对齐片段，按最后申请通道归属，不等同于接口失败率。</p>
    <Table columns={["通道","阶段","项目 / 版本","调用","成功率","失败","重试 / 占比","缺段 / 申请","首段耗时","成本 USD / 有报价数"]} rows={report.rows.map(r=>[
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
    <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">{checks.map(([key,label,ready])=><div key={key} className="border rounded-xl p-3 border-divider">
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
    <Table columns={["时间","账号 ID","试听 / 请求 ID","通道 / 模型 / 音色","状态 / 错误","提交时间","文稿 / 实际时长","计价方式","实际扣费 / 待取回","流水","成本 USD","直接复用版本"]} rows={report.items.map(r=>[
      date(r.createdAt),r.userId,<span key="id">{r.id}<br/>{r.requestId}</span>,`${r.provider} / ${r.model || missing} / ${r.voice}`,[statuses[r.status]||r.status,r.errorCode].filter(Boolean).join(" · "),
      r.submittedAt?date(r.submittedAt):missing,`${r.characters??missing} 字 / ${r.audioMs==null?missing:`${(r.audioMs/1000).toFixed(3)}s`}`,
      r.billingUnit==="tokens"?"按 token":r.billingUnit?`${r.billingRate??missing} 积分 / ${{characters:"100 字",seconds:"10 秒",minutes:"分钟",clip:"段"}[r.billingUnit]||r.billingUnit}`:missing,
      `${r.amount!=null?-r.amount:r.credits===0?0:missing} / ${r.status==="held"?r.credits:0}`,r.transaction,r.costUsd??missing,r.reusedVersions?<button type="button" className="text-primary" key="uses" onClick={()=>lookupSample(r.id)}>{r.reusedVersions} 个版本 · 查看</button>:0])}/>
    <div className="an-shot-tools"><button className={button} type="button" disabled={page<=1} onClick={()=>turn(n=>n-1)}>上一页</button> 第 {page} 页 <button className={button} type="button" disabled={!report.more} onClick={()=>turn(n=>n+1)}>下一页</button> <button className={button} type="button" onClick={reload}>刷新</button></div>
  </section>;
}
export default function VideoRecords() {
  const [readiness,check]=useState(false);
  const [diagnostics,toggle]=useState(false),[samples,showSamples]=useState(false);
  const [draft,edit]=useState({}),[filters,search]=useState({page:1}),[detail,open]=useState(null);
  const [data,loading,reload]=useRecords(recordsUrl(filters));
  const set=(k,v)=>edit(prior=>({...prior,...(["from","to"].includes(k)?{since:"",until:""}:{}),...(k==="stage"?{failureChannel:""}:{}),[k]:v}));
  const apply=values=>{edit(values);search({...values,page:1});open(null);};
  const lookupSample=id=>{apply({q:id});showSamples(true);toggle(false);};
  const items=data?.items || [];
  return <div className="space-y-5 text-primary-text">
    <header><h1 className="text-xl font-bold">视频生成记录</h1><p className="mt-2 text-xs text-secondary-text">每个动画版本或普通视频任务一条。已扣按净额计，预留与待结算不计入；旧记录缺失的数据不推算。</p></header>
    <form className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" onSubmit={e=>{e.preventDefault();apply(draft);reload();}}>
      {[["q","任务 / 试听 / 请求 / 流水 / 结算键"],["account","账号 / 邮箱 / 用户 ID"],["project","项目名或 ID"],["model","模型或通道"],["voice","音色或语音通道"],["from","起始日期"],["to","结束日期"]].map(([k,label])=><label className="grid gap-1 text-xs text-secondary-text" key={k}>{label}<input type={["from","to"].includes(k)?"date":"text"} maxLength={160} className={field} value={draft[k]||""} onChange={e=>set(k,e.target.value)}/></label>)}
      {[["type","全部方式",{html:"HTML",svg:"SVG",video:"普通视频"}],["status","全部状态",statuses],["stage","失败阶段",phases],["order","最新在前",{asc:"最早在前"}]].map(([key,label,options])=><Choice className={field} key={key} aria-label={label} value={draft[key]||""} onChange={e=>set(key,e.target.value)}><option value="">{label}</option>{Object.entries(options).map(([id,title])=><option value={id} key={id}>{title}</option>)}</Choice>)}
      <div className="flex gap-2"><button type="submit" className={`${button} bg-primary text-primary-btn-text`}>查询</button><button className={button} type="button" onClick={()=>apply({})}>清空</button></div>
    </form>
    <button type="button" className={button} aria-expanded={readiness} onClick={()=>check(v=>!v)}>{readiness?"收起上线检查":"上线配置检查"}</button>
    {readiness && <Readiness/>}
    <button type="button" className={button} aria-expanded={samples} onClick={()=>showSamples(v=>!v)}>{samples?"收起独立试听":"核对独立试听"}</button>
    {samples && <SampleRecords key={JSON.stringify(filters)} filters={filters} lookupSample={lookupSample}/>}
    {filters.since && <button className={button} type="button" onClick={()=>apply({...filters,since:"",until:"",failureChannel:"",shortage:"",stage:""})}>诊断区间 {date(filters.since)} — {date(filters.until)} {filters.failureChannel || ""} ×</button>}
    {filters.shortage && <button className={button} type="button" onClick={()=>apply({...filters,shortage:""})}>旁白缺段：{filters.shortage} ×</button>}
    <button className={button} type="button" aria-expanded={diagnostics} onClick={()=>toggle(v=>!v)}>{diagnostics?"收起通道诊断":"查看通道诊断（默认近 7 天，最长 32 天）"}</button>
    {diagnostics && <Diagnostics filters={filters} apply={values=>{toggle(false);apply(values);}}/>}
    {!data?loading:<>
      <p className="text-sm">本页 {new Set(items.map(r=>r.project).filter(Boolean)).size} 个有编号项目 · {items.length} 条记录</p>
      <Table columns={["发起 / 最近进度","方式","项目与版本","任务 ID / 用户 ID","状态与进度","模型或通道","片长 / 耗时","已扣 / 待结算 / 预留","操作"]} rows={items.map(r=>[<span key="date">{date(r.created)}<br/>{date(r.updated)}</span>,r.kind.toUpperCase(),<button type="button" key="project" disabled={!r.project} className="text-primary" onClick={()=>apply({project:r.project})}>{r.name && <>{r.name}<br/></>}{r.project||missing} {r.version && `V${r.version}`}</button>,<span key="id">{r.id}<br/>{r.owner}</span>,<Progress key="progress" record={r}/>,r.provider||r.model,<span key="time">{r.duration?`${r.duration}s`:missing}<br/>{elapsed(r.created,r.ended)}</span>,`${r.credits??missing} / ${r.pending||0} / ${r.heldCredits||0}`,<button key="detail" className="text-primary" onClick={()=>open(r.id)}>查看明细</button>])}/>
      <div className="flex justify-end gap-3 items-center text-xs"><button className={button} disabled={filters.page===1} onClick={()=>search({...filters,page:filters.page-1})}>上一页</button>第 {filters.page} 页<button className={button} disabled={!data.more} onClick={()=>search({...filters,page:filters.page+1})}>下一页</button></div>
    </>}
    {detail && <RecordDetails lookupSample={lookupSample} changed={reload} id={detail} close={()=>open(null)} project={project=>apply({project})}/>}
  </div>;
}
