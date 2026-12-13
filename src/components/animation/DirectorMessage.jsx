import { ArrowUpRight, BookOpen, ChevronDown } from "lucide-react";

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

// A small, text-only subset for ordinary assistant replies and older projects.
export function AssistantText({ text }) {
  if (!text) return null;
  const blocks = [];
  let list = null;
  for (const row of text.split(/\r?\n/)) {
    const line = row.trim();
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
  return <div className="an-prose">{blocks.map(({ tag:Tag, items, value }, i) => Tag === "hr" ? <hr key={i}/> :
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
