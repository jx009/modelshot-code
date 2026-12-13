import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import DirectorMessage from "../../src/components/animation/DirectorMessage.jsx";
import { publicAnimationMessage, publicUsage, researchContext, researchFacts, researchSources } from "../../src/lib/domain/studio/animation-project.js";

const render = message => renderToStaticMarkup(<DirectorMessage message={message} zh/>);
const text = "# 90秒看懂王朝更替\n- **画面比例：**9:16\n---\n> 这是调研阶段的草稿";
const sources = [
  { title:'**历史资料** <table id="1">', url:"https://example.org/history?id=1&utm_source=openai#p2" },
  { title:"重复引用", url:"https://example.org/history?id=1" },
  { title:"无效引用", url:"javascript:void(0)" },
];

describe("director chat", () => {
  it("projects legacy research as a single collapsed citation card without publishing the draft", () => {
    const legacy = { id:"one", role:"assistant", tools:["web_research"], text, sources, threshold:10 };
    const message = publicAnimationMessage(legacy);
    expect(message).toMatchObject({ id:"one", kind:"research", threshold:10 });
    expect(message).not.toHaveProperty("text");
    expect(legacy.text).toBe(text);
    const expected = [{ title:"历史资料", url:"https://example.org/history?id=1" }];
    expect(message.sources).toEqual(expected);
    expect(publicUsage({sources}).sources).toEqual(expected);
    expect(researchSources(sources.map(url_citation => ({ type:"url_citation", url_citation })))).toEqual(expected);
    const html = render(message);
    expect(html).toContain("<details");
    expect(html).toContain("1 条来源");
    expect(html).toContain('href="https://example.org/history?id=1"');
    expect(html).not.toMatch(/90秒|9:16|utm_source|table|重复引用|无效引用|<details open/);
  });

  it("does not expose a research answer with no usable citations", () => {
    const html = render({ role:"assistant", tools:["web_research"], sources:[], text });
    expect(html).toContain("未找到可引用的来源");
    expect(html).not.toContain("90秒");
  });

  it("shows only bounded sourced facts, never raw research or internal validation copy",()=>{
    const facts=researchFacts("FACT: **已核对时间线** [来源](https://example.org/)\nFACT: 画幅 9:16\n# 底稿",sources);
    const html=render(publicAnimationMessage({role:"assistant",kind:"research",facts,sources}));
    expect(html).toContain("已核对时间线");
    expect(html).not.toMatch(/画幅|9:16|底稿|\*\*/);
    expect(researchFacts("FACT: 不能验证",[])).toEqual([]);
    expect(publicAnimationMessage({role:"assistant",problem:"internal details"}).problem).toBe(true);
  });

  it("passes only fact lines to planning and reiterates the requested format", () => {
    const notes = `${text}\nFACT: 秦统一六国。`;
    const context = researchContext(notes,[sources[1]],60,"16:9");
    expect(context).toContain("60s, 16:9");
    expect(context).toContain("秦统一六国");
    expect(context).not.toMatch(/90秒|9:16|草稿/);
    expect(researchContext(notes,[],60,"16:9")).not.toContain("秦统一六国");
  });

  it("formats assistant text but keeps the user's literal input and never embeds remote markup", () => {
    const html = render({ role:"assistant", text:`${text}\n[参考](https://example.org/) <img src=x>` });
    expect(html).toContain("<h4>90秒看懂王朝更替</h4>");
    expect(html).toContain("<li><strong>画面比例：</strong>9:16</li>");
    expect(html).toContain("<blockquote>这是调研阶段的草稿</blockquote>");
    expect(html).not.toMatch(/\*\*|---|href=|<img|https:/);
    expect(render({ role:"user", text })).toContain("**画面比例：**");
  });
});

it('renders a finished-shot toolbar without reading a missing script description or narration',async()=>{
  const {default:ShotFields,ShotToolbar}=await import('../../src/components/animation/ShotFields.jsx');
  const rows=[{shotId:'a',title:'第七镜',duration:7,transition:'fade',locked:false},{shotId:'b',title:'尾声',duration:4,transition:'cut',locked:false}];
  const html=renderToStaticMarkup(<><ShotToolbar finished zh history={{rows,past:[],future:[]}}/><ShotFields finished zh rows={rows} i={0}/></>);
  expect(html).toContain('第七镜');expect(html).not.toContain('请补齐标题');
});
