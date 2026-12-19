import { ArrowUpRight, BookOpen, ChevronDown, Clapperboard, PanelsTopLeft } from "lucide-react";

// Only provider citations get links. Never inject model HTML, load inline images
// or treat links embedded in generated prose as verified sources.
function inline(text) {
  const copy = text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<\/?[a-z][^>]*>/gi, "");
  return copy.split(/(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`)/g).map((part,i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith("`")) return <code key={i}>{part.slice(1,-1)}</code>;
    return <strong key={i}>{part.slice(2,-2)}</strong>;
  });
}

// A wide Markdown table does not fit the chat column. Keep each row's labels
// next to its values, without accepting HTML or turning model URLs into links.
function cells(line) {
  return line.replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, "|"));
}

function dataRows(lines, start) {
  if (!lines[start].includes("|") || !lines[start+1]?.includes("|")) return null;
  const keys = cells(lines[start]);
  const divider = cells(lines[start+1]);
  if (keys.length < 2 || divider.length !== keys.length || !divider.every(cell => /^:?-{3,}:?$/.test(cell))) return null;
  const rows=[];
  for (let i=start+2; lines[i]?.includes("|"); i++) {
    const row=cells(lines[i]);
    if (row.length !== keys.length) break;
    rows.push(row);
  }
  return rows.length ? {keys,rows} : null;
}

// A small, text-only subset for ordinary assistant replies and older projects.
export function AssistantText({ text }) {
  if (!text) return null;
  const blocks = [];
  let list = null;
  const lines = text.split(/\r?\n/).map(line => line.trim());
  for (let i=0; i<lines.length; i++) {
    const line = lines[i];
    const data = dataRows(lines, i);
    if (data) {
      list=null;
      blocks.push(data);
      i+=data.rows.length+1;
      continue;
    }
    const item = line.match(/^([-+*]|\d+[.)])\s+(.+)/);
    if (item) {
      const tag = item[1].length === 1 ? "ul" : "ol";
      if (list?.tag !== tag) {
        list = { tag, items:[] };
        blocks.push(list);
      }
      list.items.push(item[2]);
      continue;
    }
    list = null;
    if (!line || /^```/.test(line)) continue;
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(line)) blocks.push({ tag:"hr" });
    else if (/^#{1,6}\s/.test(line)) blocks.push({ tag:"h4", value:line.replace(/^#+\s*/,"") });
    else if (line.startsWith(">")) blocks.push({ tag:"blockquote", value:line.replace(/^>+\s*/,"") });
    else blocks.push({ tag:"p", value:line });
  }
  return <div className="an-prose">{blocks.map(({ tag:Tag, items, value, keys, rows }, i) => rows ?
    <div key={i} className="vs-prose-rows">{rows.map((row,j) => <dl key={j}>
      {row.map((cell,k) => <div key={k}><dt>{inline(keys[k])}</dt><dd>{inline(cell || "—")}</dd></div>)}
    </dl>)}</div> : Tag === "hr" ? <hr key={i}/> :
    <Tag key={i}>{items ? items.map((item,j) => <li key={j}>{inline(item)}</li>) : inline(value)}</Tag>)}</div>;
}

function ResearchCard({ sources,facts=[], zh }) {
  const t = (cn,en) => zh ? cn : en;
  const items = (sources || []).flatMap(source => {
    try {
      const url = new URL(source.url);
      if (url.protocol !== "https:" || url.username || url.password) return [];
      const host = url.hostname.replace(/^www\./, "");
      return [{ host, url:url.href, title:source.title || host }];
    } catch { return []; }
  });
  if (!items.length) return <div className="an-research-empty"><BookOpen size={16}/>{t("未找到可引用的来源，已跳过调研内容。", "No usable citations. Research notes were discarded.")}</div>;
  const hosts = [...new Set(items.map(item => item.host))];
  return <details className="an-references">
    <summary>
      <span className="an-book"><BookOpen size={17}/></span>
      <span><strong>{t("联网调研", "Web research")}</strong><small>{hosts.slice(0,2).join(" · ")}{hosts.length > 2 && " …"}</small></span>
      <span>{t(`${items.length} 条来源`, `${items.length} ${items.length === 1 ? "source" : "sources"}`)}</span>
      <ChevronDown size={15}/>
    </summary>
    {facts.length>0 && <div className="an-fact-notes"><strong>{t("调研摘要 · 请核对原文","Research notes · verify against sources")}</strong>
      <ul>{facts.map(fact=><li key={fact}>{fact}</li>)}</ul></div>}
    <ol>{items.map(({url,host,title}, i) => <li key={url}>
      <a href={url} target="_blank" rel="noopener noreferrer">
        <span>{String(i+1).padStart(2,"0")}</span><span>{title}{title !== host && <small>{host}</small>}</span><ArrowUpRight size={14}/>
      </a>
    </li>)}</ol>
  </details>;
}

export default function DirectorMessage({ message, zh }) {
  if (message.role === "user") return <p className="whitespace-pre-wrap break-words">{message.text}</p>;
  if (message.kind === "research" || message.sources || message.tools?.includes("web_research")) return <ResearchCard sources={message.sources} facts={message.facts} zh={zh}/>;
  return message.plan ? null : <AssistantText text={message.text}/>;
}

// The history card describes the approved draft, not necessarily the current
// cut. Only the active plan links to the board; old rows never seek a new cut.
export function ScriptOutline({plan,zh,onBoard,estimate,autoApproved,voiceSteps}) {
  const t=(cn,en)=>zh?cn:en;
  const scenes=plan.scenes || [];
  const duration=Number(scenes.reduce((n,scene)=>n+scene.duration,0).toFixed(2));
  const captions=plan.captions!=="off" && scenes.some(scene=>scene.narration);
  return <section className="vs-outline-card">
    <header><Clapperboard size={16}/><span>{t("分镜脚本","Storyboard")}</span>
      {onBoard && <button type="button" onClick={onBoard}><PanelsTopLeft size={14}/>{t("查看分镜","View board")}</button>}
    </header>
    <h3>{plan.title || t("视频提纲","Film outline")}</h3>
    <div className="vs-outline-meta"><span>{t(`${scenes.length} 镜`,`${scenes.length} shots`)}</span>
      <span>{t(`规划时长 ${duration} 秒`,`Planned ${duration}s`)}</span><span>{captions?t("同步字幕","Synced captions"):t("无字幕","No captions")}</span></div>
    <details>
      <summary>{t("内容提纲","Outline")}<ChevronDown size={15}/></summary>
      <ol>{scenes.map((scene,i)=><li key={scene.shotId || i}>
        <span>{String(i+1).padStart(2,"0")}</span><strong>{scene.title}</strong><time>{scene.duration}s</time>
      </li>)}</ol>
      {(estimate?.length>0 || voiceSteps>0) && <div className="vs-outline-notes">
        {voiceSteps>0 && <span>{t(`解说 ${voiceSteps} 段`,`${voiceSteps} voice clips`)}</span>}
        {estimate?.length>0 && <span>{t(`当时预估 ${[...new Set(estimate)].join("–")} 积分，按实际用量结算，非上限。`,`Original estimate: ${[...new Set(estimate)].join("–")} credits, not a cap. Billed by usage.`)}</span>}
        {autoApproved && <span>{t("已自动确认","Auto-approved")}</span>}
      </div>}
    </details>
  </section>;
}
