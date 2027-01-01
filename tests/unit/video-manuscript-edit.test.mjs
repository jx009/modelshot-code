import {describe,expect,it} from "vitest";
import {changedRanges,mergeLock,moveLocks,validLocks} from "../../src/lib/video/manuscript-edit.js";
import {classifyWriting,incomingScript,pastedScript,sourceDraft} from "../../src/lib/video/writing-brief.js";
import {animationBrief,animationDraftError} from "../../src/components/video/animation-creation.js";
import {resolveWritingInput} from "../../src/lib/domain/studio/writing-brief.js";
import {sourceText} from "../../src/lib/video/manuscript.js";

describe("identifying a manuscript without overriding the author",()=>{
  const text="大家好，我是小 Love。\n第一步，打开画板。";
  const lead="下面是我的稿子，根据我的稿子生成视频：";
  it("isolates a specific lead-in, including a pasted script after adding a production note",()=>{
    expect(pastedScript({},lead+text)).toMatchObject({writing:"exact",scriptNotes:lead,manuscript:{mode:"exact",text}});
    expect(pastedScript({writingChoice:"exact"},lead+text,"用暖色")).toMatchObject({scriptNotes:"用暖色\n"+lead,manuscript:{text}});
    expect(incomingScript({},text,"","开场口播稿.txt").writing).toBe("exact");
    expect(incomingScript({writingChoice:"auto"},text,"","开场口播稿.txt")).toMatchObject({writing:"auto",manuscript:{mode:"guided",level:"auto",text}});
    expect(pastedScript({writingChoice:"auto"},text)).toBeNull();
  });
  it("keeps a long production prompt, outline and storyboard separate from spoken copy",()=>{
    const brief="视频制作总提示词：入门完整教程\n一、视频制作定位\n请你扮演一名专业导演。\n"+"开场用真实场景，配合实际演示。\n".repeat(320);
    expect(brief.length).toBeGreaterThan(4000);
    expect(resolveWritingInput({raw:brief},{kind:"topic"})).toEqual({brief,mapping:[]});
    expect(()=>resolveWritingInput({raw:"文".repeat(11001)},{kind:"topic"})).toThrow(/11000/);
    for (const sample of [brief,"# 早餐\n- 选食材\n- 做法\n- 出锅","镜头1\n画面：面团\n镜头2\n画面：面包"]) {
      expect(classifyWriting(sample)).toEqual({mode:"auto"});
      expect(pastedScript({},sample)).toBeNull();
    }
    expect(incomingScript({writingChoice:"exact"},brief).manuscript.text).toBe(brief);
    expect(incomingScript({},text,"请将这篇文章改写成教程。").writing).toBe("auto");
  });
  it("leaves an ambiguous article intact and requests an explicit choice",()=>{
    const unknown="清晨湖面上升起了薄雾，几只水鸟掠过。".repeat(20);
    const draft=pastedScript({},unknown);
    expect(draft.needsWritingChoice).toBe(true);
    expect(draft.manuscript.text).toBe(unknown);
    expect(animationDraftError(animationBrief("html",draft,null,[],true),true)).toContain("请选择");
  });
  it("excludes missing pictures from the verbatim source, quotes and spoken parts even without a real screenshot",()=>{
    const raw="大家好，今天来演示。\r\n[图片][image]\r\n### 第一步\r\n打开[帮助](https://example.test/start)，**点击[确认]**。![image-20261225124804436]";
    const copy="大家好，今天来演示。\r\n第一步\r\n打开帮助，点击[确认]。";
    const draft=pastedScript({},lead+raw);
    expect(draft).toMatchObject({writing:"exact",scriptNotes:lead,manuscript:{text:copy},scriptCleanup:{original:raw,placeholders:3}});
    const {prepared,seconds}=animationBrief("html",draft,null,[],true);
    expect(prepared.source.parts.map(part=>sourceText(prepared.source,part)).join("")).toBe(copy);
    expect(seconds).toBe(animationBrief("html",sourceDraft({},copy,lead,"","exact"),null,[],true).seconds);
    expect(incomingScript({writingChoice:"auto"},raw).manuscript.text).toBe(raw);
  });
  it.each([
    ["甲[图片][image]乙，[图片 01]丙![image-20261225124804436]。","甲乙，丙。"],
    ["甲【图片】［IMAGE］[img][image.png]\uFFFC乙[图片加载失败]。","甲乙。"],
    ["A [image] B ![missing]() C","A B C"],
    ["  A![image-12][按钮]B，2 ** 3 ** 4、__init__  ","  A[按钮]B，2 ** 3 ** 4、__init__  "],
    ["A https://example.test/[image]B","A B"],
    ["开头。\n\n[图片][image]\n\n结尾。\n[图片]\n[image]","开头。\n\n结尾。"],
    ["[https://example.test/page)](https://example.test/page\\))![image-123]然后继续。","然后继续。"],
    ["读[说明](https://example.test/a)，参考 https://example.test/p?x=1，再看这里（https://example.test）。","读说明，参考，再看这里。"],
    ["\\### 步骤\\\n\\*\\*重点\\*\\*，点击[按钮]。\\\n[图片]","步骤\n重点，点击[按钮]。"],
    ["[图片][image]",""],
  ])("removes only non-spoken article fragments (case %#)",(raw,expected)=>{
    expect(incomingScript({writingChoice:"exact"},raw).manuscript.text).toBe(expected);
  });
  it("protects real bracketed copy, values, code examples and production notes",()=>{
    const raw="  [1] [提示] [图片设置] 【第一步】 C# 2 * 3 = 6，image-123，90%。\r\n"+
      "`[image]`\r\n~~~md\r\n![示例](https://example.test/a.png)\r\n~~~\r\n";
    const notes="使用[图片]，参考 https://example.test/notes";
    expect(incomingScript({writingChoice:"exact"},raw,notes)).toMatchObject({manuscript:{text:raw},scriptNotes:notes,scriptCleanup:null});
  });
  it("controls speech rate only on compatible voices and respects a manual speed",()=>{
    const draft={...sourceDraft({},text,"","","exact"),pace:"brisk"};
    const offer={managed:true,provider:"v",defaultVoice:"speaker",speed:true,cost:1,quote:"q"};
    const quote=(draft,voice=offer)=>animationBrief("html",draft,null,[voice],true);
    expect(quote(draft).sound.voice.speed).toBe(1.1);
    expect(quote({...draft,pace:"calm"}).sound.voice.speed).toBe(.9);
    expect(quote(draft,{...offer,speed:false}).sound.voice.speed).toBeUndefined();
    expect(quote({...draft,audio:{voice:{mode:"library",provider:"v",speed:1.3}}}).sound.voice.speed).toBe(1.3);
    expect(quote(draft).manuscript.text).toBe(text);
  });
});

describe("script locks and comparison",()=>{
  it("merges adjoining ranges and preserves locks when moving the surrounding text",()=>{
    const text="先说🌱树苗，再说土壤。";
    const locks=mergeLock([[2,4],[9,11]],4,6);
    expect(locks).toEqual([[2,6],[9,11]]);
    expect(validLocks(text,locks)).toBe(true);
    expect(validLocks(text,[[2,3]])).toBe(false);
    expect(validLocks(text,[[2,6],[5,8]])).toBe(false);
    expect(moveLocks(text," 🌱树苗，然后说土壤。",locks)).toEqual([[1,5],[9,11]]);
    expect(moveLocks(text,text.replace("树苗","浇水"),locks)).toBeNull();
    expect(moveLocks(text,"",locks)).toBeNull();
  });
  it.each([
    ["我来做图","我们来做图",[[],[[1,2]]]],
    ["我来做图","我做图",[[[1,2]],[]]],
    ["🌱种花，再开花","🌸种花，先浇水再开花",[[[0,2]],[[0,2],[5,8]]]],
    ["一样","一样",[[],[]]],
    ["甲".repeat(7000),"乙".repeat(6000),[[[0,7000]],[[0,6000]]]],
  ])("compares using UTF-16 offsets (case %#)",(a,b,expected)=>{
    expect(changedRanges(a,b)).toEqual(expected);
  });
});
