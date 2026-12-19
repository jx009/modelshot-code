import {describe,expect,it,vi} from "vitest";
import {approvedManuscript,intactManuscript,manuscriptGroups,prepareManuscript,restorePart,sourceText} from "../../src/lib/video/manuscript.js";
import {editableShots,planSeconds,MAX_FILM_SECONDS} from "../../src/lib/video/shot-plan.js";
import {pasteLongManuscript,animationBrief,animationQuote,animationDraftError,startAnimation} from "../../src/components/video/animation-creation.js";
import {api} from "../../src/lib/client-api.js";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ManuscriptInput from "../../src/components/video/ManuscriptInput.jsx";
import ManuscriptReview from "../../src/components/animation/ManuscriptReview.jsx";
import {revisionImpact,applyRevision} from "../../src/lib/video/production-revision.js";

vi.mock("@/lib/client-api",()=>({api:vi.fn(),requestKey:()=>"request-key"}));
vi.mock("@/lib/studio/project-list",()=>({invalidateProjectLists:vi.fn()}));

const manuscript=(text,extra={})=>({mode:"exact",text,name:"稿件.txt",level:"rewrite",locks:[],...extra});
const prepare=(text,opts)=>prepareManuscript(manuscript(text),opts);
const model={id:"test",terms:"quote",webSearch:true,pricing:{inputTokensPer1M:5,outputTokensPer1M:10},maxOutputTokens:4096};
const draft={ratio:"16:9",duration:12,prompt:"自由创作的提示",audio:{voice:{mode:"off"}}};
const briefFor=extra=>animationBrief("html",{...draft,...extra},model,[],true,true);

describe("source text and estimates",()=>{
  it.each(["  开头。  \r\n\r\n重复？\n重复？\n","First  sentence.\nSecond line… 🎞️  ","开始"+("无标点的原稿".repeat(90))+"😄收尾", "日期 1127 年，约 3.14。\n末尾。"])("keeps all characters including separators",text=>{
    const {source,seconds}=prepare(text);
    expect(source.parts.map(p=>sourceText(source,p)).join("")).toBe(text);
    expect(source.parts.every(p=>p.end-p.start<=400 && p.duration>=.5 && sourceText(source,p).isWellFormed())).toBe(true);
    expect(planSeconds(source.parts)).toBe(seconds);
  });
  it("reports over-budget or conflicting text without trimming it",()=>{
    expect(prepare("长".repeat(12001)).error).toBe("text");
    expect(prepare("长".repeat(MAX_FILM_SECONDS*4)).error).toBe("capacity");
    const manuscript={mode:"exact",text:"这一段读不完，需要更多的时间。"};
    expect(animationDraftError(briefFor({manuscript,manualDuration:true,duration:1}),true)).toContain("自动时长");
    expect(planSeconds(prepare("开头。\n结尾。",{duration:31.125}).source.parts)).toBe(31.125);
  });
  it("uses the voice and its rate on the script and does not parse commands from it",()=>{
    const offer={managed:true,provider:"tts",defaultVoice:"cn",englishVoice:"en",cost:9,meter:{unit:"characters",rate:10},voices:[{id:"en"}]};
    const brief=animationBrief("html",{...draft,audio:{},manuscript:manuscript("Wait 30 seconds. No music.")},model,[offer],true);
    expect(brief.sound.voice.id).toBe("en");
    expect(brief.sound.music).toBe("original");
    expect(brief.seconds).not.toBe(30);
    expect(animationQuote(brief).count).toBe(brief.prepared.source.parts.length);
  });
  it("preserves a paste above the freeform length without overwriting an earlier script",()=>{
    const paste="Word ".repeat(910);
    const event={preventDefault:vi.fn(),currentTarget:{value:"",selectionStart:0,selectionEnd:0},clipboardData:{getData:()=>paste}};
    const edit=vi.fn(), report=vi.fn();
    pasteLongManuscript(event,draft,edit,report,true);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(edit.mock.calls[0][0].manuscript.text).toBe(paste);
    pasteLongManuscript(event,{...draft,manuscript:manuscript("原来")},edit,report,true);
    expect(edit).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledTimes(1);
  });
  it("does not silently move a lock when voice settings change boundaries",()=>{
    const brief=briefFor({manuscript:manuscript("第一段。\n第二段。",{mode:"guided",locks:[1]}),lockedRanges:[[0,1]]});
    expect(brief.prepared.error).toBe("locks");
  });
  it("sends a separate consented source with mandatory review and no web search",async()=>{
    const brief=briefFor({manuscript:manuscript("不要发送这段文字给搜索服务。")});
    const ref={current:null};
    await expect(startAnimation(brief,ref,"user")).rejects.toThrow("INVALID_INPUT");
    expect(api).not.toHaveBeenCalled();
    api.mockResolvedValue({sessionId:"made"});
    await startAnimation(brief,ref,"user",{shareSources:true,research:true,autoApprove:true});
    const body=api.mock.calls[0][1].body;
    expect(body).toMatchObject({manuscript:{text:brief.manuscript.text,consent:true},autoApprove:false,storyPass:false,research:false});
    expect(body.prompt).not.toContain(brief.manuscript.text);
    expect(briefFor({}).storyPass).toBe(true);
    expect(animationBrief("svg",{...draft,manuscript:brief.manuscript},model,[],true).manuscript).toBeNull();
  });
});

describe("approval and changes",()=>{
  const {source}=prepare("一段旁白。\r\n第二段。");
  const scenes=source.parts.map((part,i)=>({shotId:"s"+i,narration:sourceText(source,part),sourcePart:i+1,duration:part.duration,title:"镜头",description:"运镜"}));
  const plan={manuscript:source,scenes};
  it("checks locked copy, identity and order against the stored proposal",()=>{
    const rows=editableShots(scenes);
    rows[0].narration=rows[0].narration.trim();
    const approved=approvedManuscript(plan,rows);
    expect(intactManuscript(source,approved)).toBe(true);
    expect(approvedManuscript(plan,rows.slice(1))).toBeNull();
    expect(approvedManuscript(plan,[...rows].reverse())).toBeNull();
    expect(approvedManuscript(plan,[rows[0],...rows])).toBeNull();
    expect(approvedManuscript(plan,[{...rows[0],narration:"篡改"},rows[1]])).toBeNull();
    expect(revisionImpact(approved,{shotId:"s0",base:"运镜",description:"推近",narration:rows[0].narration}).speech).toBe(false);
  });
  it("only revises a locked passage on explicit user action and preserves other takes",()=>{
    const version={manuscript:source,scenes:approvedManuscript(plan,editableShots(scenes)).map((row,i)=>({
      ...row,ready:true,index:i+1,voiceId:"voice-"+i
    }))};
    const edit={shotId:"s0",base:"运镜",description:"运镜",narration:"用户改好的第一段。",composition:"auto"};
    expect(revisionImpact(version.scenes,edit)).toBeNull();
    edit.reviseSource=true;
    const impact=revisionImpact(version.scenes,edit,{recordingEnabled:true});
    expect(impact.pending).toEqual([1]);
    expect(impact.missing).toEqual([1]);
    applyRevision(version,impact,edit);
    expect(version.manuscript.original).toBe(source.text);
    expect(version.manuscript.text).toBe("用户改好的第一段。\r\n第二段。");
    expect(intactManuscript(version.manuscript,version.scenes)).toBe(true);
    expect(version.scenes[0].voiceId).toBeUndefined();
    expect(version.scenes[1].voiceId).toBe("voice-1");
    expect(source.text).toBe("一段旁白。\r\n第二段。");
  });
  it("renders both source modes, comparison and the independent SVG input",()=>{
    const render=brief=>renderToStaticMarkup(createElement(ManuscriptInput,{brief,zh:true},"normal"));
    expect(render(briefFor({}))).toContain("严格照稿");
    expect(render(briefFor({manuscript:manuscript(source.text)}))).toContain("视频原稿");
    expect(render(briefFor({manuscript:manuscript(source.text,{mode:"guided"})}))).toContain("大纲扩写");
    expect(render(animationBrief("svg",draft,model,[],true))).toBe("normal");
    const guided={...plan,manuscript:{...source,mode:"guided"}};
    const comparison=renderToStaticMarkup(createElement(ManuscriptReview,{plan:guided,scenes:[{...scenes[0],narration:"新版解说词"},scenes[1]],edits:{},zh:true}));
    expect(comparison).toContain("逐段对照");
    expect(comparison).toContain("新版解说词");
    expect(comparison).toContain("用原文");
  });
  it("restores a multi-shot expansion and keeps the remaining part locked",()=>{
    const guided={...source,mode:"guided",level:"expand",locks:[2]};
    const expanded=[{...scenes[0],narration:"一段旁白，"},{...scenes[0],shotId:"extra",narration:"两个镜头。"},scenes[1]];
    const proposal={manuscript:guided,scenes:expanded};
    const group=manuscriptGroups(guided,expanded)[0], rows=editableShots(expanded);
    const reverted=restorePart(rows,rows,group,true);
    expect(approvedManuscript(proposal,[rows[0],rows[2]])).toBeNull();
    expect(approvedManuscript(proposal,reverted).map(s=>s.narration).join("")).toBe(source.text);
    expect(restorePart(reverted,rows,group,false)).toEqual(rows);
    expect(approvedManuscript(proposal,[reverted[0],{...reverted[1],narration:"改动"}])).toBeNull();
  });
});
