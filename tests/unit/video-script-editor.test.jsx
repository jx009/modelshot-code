// @vitest-environment jsdom
import {useState} from "react";
import {afterEach,describe,it,expect,vi} from "vitest";
import {cleanup,render,screen,fireEvent} from "@testing-library/react";
import {applySuggestions,editParagraph,scriptIssues,changeLine,editableRange} from "../../src/lib/video/script-editor.js";
import {prepareSuggestions,suggestionMessages,reviewSuggestions,attachReview,copyTool} from "../../src/lib/domain/studio/script-suggestions.js";
import {copyIntent,proposedCopy} from "../../src/lib/video/edit-intent.js";
import {revisionImpact,applyRevision} from "../../src/lib/video/production-revision.js";
import {spokenSeconds,prepareManuscript} from "../../src/lib/video/manuscript.js";
import {MAX_FILM_SECONDS} from "../../src/lib/video/shot-plan.js";
import ScriptEditor from "../../src/components/animation/ScriptEditor.jsx";
import ChatShotEdit from "../../src/components/animation/ChatShotEdit.jsx";

vi.mock("@/components/ui/Modal",()=>({default:({children})=><section>{children}</section>}));
vi.mock("../../src/components/animation/PersonalVoices.jsx",()=>({default:()=>null}));
afterEach(cleanup);
const rows=["别急，先听听这个故事。","接下来我们看第二段。"].map((narration,i)=>({
  shotId:"s"+i,index:i+1,title:"标题"+i,narration,description:"展示日记",ready:true,duration:5,transition:"cut"
}));
const question={kind:"script",id:"q",plan:{scenes:rows},stepCredits:3};
const range={shotId:"s0",start:3,end:6};
const request=prepareSuggestions(question,{rows,range},"口语化");
const change={number:1,text:"听听",reason:"更紧凑"};
const changes=reviewSuggestions(request,{changes:[change]});
describe("reviewing the current script",()=>{
  it("recovers uncited details from the full article in an older summary, never from client metadata",()=>{
    const {source}=prepareManuscript({mode:"guided",level:"summary",text:"我讲了一个故事。\n下雨那天，赶末班车的人都在桥下躲雨。"});
    const plan={autoDuration:true,manuscript:source,scenes:rows.map(r=>({...r,sourceParts:[1]}))};
    const manual=[rows[0],{...rows[1],duration:11}];
    const req=prepareSuggestions({...question,plan},{rows:manual,restoreDetails:true},"帮我找回遗漏的细节");
    const messages=suggestionMessages(req,plan,"用第一人称");
    expect(messages[1].content).toContain("末班车");
    expect(messages[1].content).toContain("第一人称");
    expect(JSON.stringify(req)).not.toContain("末班车");
    const script=JSON.parse(messages.at(-1).content.split("only. ")[1]);
    expect(script[0]).toMatchObject({timing:"auto",relatedParts:[1]});
    expect(script[0].seconds).toBeUndefined();
    expect(script[1].seconds).toBe(11);
    expect(copyTool(req,plan).function.parameters.properties.changes.items.required).toContain("detail");
    const recovered={number:1,part:2,detail:"末班车",text:"我记得那天下雨了，赶末班车的人都在桥下躲雨。",reason:"补回当时的场景"};
    const reply=extra=>({intent:"restore",changes:[{...recovered,...extra}]});
    expect(reviewSuggestions(req,{...reply(),intent:"edit"},plan)).toBeNull();
    for (const extra of [{part:1},{part:3},{detail:"头班车"},{text:"先来听这个故事吧！"},{detail:"故事",part:1,text:"听我讲个故事。"},{text:"赶末班车的有 98 人。"}]) {
      expect(reviewSuggestions(req,reply(extra),plan)).toEqual([]);
    }
    const result=reviewSuggestions(req,reply(),plan);
    expect(result[0]).toMatchObject({sourcePart:2,detail:"末班车",updated:recovered.text});
    expect(applySuggestions(manual,result,true,new Map(rows.map(s=>[s.shotId,s])))[0].duration).toBeGreaterThan(5);
    const free=prepareSuggestions({...question,plan},{rows},"怎么只剩这么点了");
    expect(reviewSuggestions(free,reply(),plan)).toEqual(result);
    expect(reviewSuggestions(free,{intent:"edit",changes:[change]},plan)).toHaveLength(1);
    expect(prepareSuggestions(question,{rows,restoreDetails:true},"扩写")).toBeNull();
  });
  it("offers a grounded expansion with reviewable evidence while leaving the original draft untouched",()=>{
    const {source}=prepareManuscript({mode:"guided",level:"auto",text:"只说开头。\n我赶上了末班车。"});
    const suggest=vi.fn();
    const review={changes:[{shotId:"s0",original:rows[0].narration,updated:"我赶上了末班车。",reason:"补足经历",sourcePart:2,detail:"末班车"}]};
    render(<ScriptEditor edits={{history:{rows},automatic:true,suggest,review}} locked={()=>false} source={source} zh/>);
    fireEvent.click(screen.getByText("按原稿扩写"));
    expect(suggest).toHaveBeenCalledWith(expect.stringContaining("完整原稿"),null,true);
    expect(screen.getByText(/原稿第 2 段/)).toBeTruthy();
    expect(screen.getByLabelText("第 1 段旁白").value).toBe(rows[0].narration);
  });
  it("limits edits to a selection and rejects out-of-range or duplicated changes",()=>{
    expect(JSON.parse(suggestionMessages(request).at(-1).content.split("only. ")[1])[0].editable).toBe("先听听");
    expect(changes).toEqual([{shotId:"s0",original:rows[0].narration,updated:"别急，听听这个故事。",reason:"更紧凑"}]);
    for (const other of [{number:2},{number:-1},{number:"1"},{text:"字".repeat(400)},{text:"\uD800"}]) {
      expect(reviewSuggestions(request,{changes:[{...change,...other}]})).toBeNull();
    }
    expect(reviewSuggestions(request,{changes:[change,change]})).toBeNull();
    expect(editableRange("笑😄",1,2)).toBe(false);
    expect(prepareSuggestions(question,{rows,range:{shotId:"wrong",start:0,end:1}},"修改")).toBeNull();
  });
  it("protects strict text and locked passages based on the original proposal",()=>{
    const {source}=prepareManuscript({mode:"exact",text:"第一段。\n第二段。"});
    const scenes=rows.map((row,i)=>({...row,narration:i?"第二段。":"第一段。",sourcePart:i+1}));
    const plan={scenes,manuscript:source};
    expect(prepareSuggestions({...question,plan},{rows:scenes},"rewrite")).toBeNull();
    plan.manuscript={...source,mode:"guided",locks:[1]};
    expect(prepareSuggestions({...question,plan},{rows:scenes},"rewrite").targets).toEqual([{number:2,start:0,end:4}]);
    expect(prepareSuggestions({...question,plan},{rows:scenes,range},"rewrite")).toBeNull();
  });
  it("keeps the approval turn, custom draft, edit history and costs separate",()=>{
    const messages=[{role:"user",text:"我的要求"},question];
    const edited=[{...rows[0],narration:"我手动修改了。"},rows[1]];
    const req=prepareSuggestions(question,{rows:edited},"精简");
    const review=attachReview(messages,req,{changes:[],cost:2},{stepCredits:2});
    expect(review).toHaveLength(2);
    expect(review.at(-1)).toMatchObject({kind:"script",id:"q",stepCredits:5,copyReview:{rows:edited}});
    expect(question.copyReview).toBeUndefined();
    expect(attachReview(messages,{...req,questionId:"old"},{})).toBeNull();
    expect(applySuggestions(edited,changes,true)).toEqual(edited);
    expect(applySuggestions(rows,changes,true)[0].duration).toBe(spokenSeconds(changes[0].updated));
    expect(changeLine(rows[1],"短句。",false).duration).toBe(5);
    const originals=new Map(rows.map(s=>[s.shotId,s]));
    const manual={...rows[0],duration:9};
    expect(changeLine(manual,"短句。",true,originals).duration).toBe(9);
    expect(applySuggestions([manual],changes,true,originals)[0].duration).toBe(9);
    expect(applySuggestions([rows[0],{...rows[1],duration:MAX_FILM_SECONDS}],changes,true)).toBeNull();
    expect(scriptIssues([{...rows[0],duration:.5},rows[0]]).map(i=>i.type)).toEqual(["dense","repeat"]);
  });
  it("submits the selected span only, shows the proposal and applies edits explicitly",()=>{
    const suggest=vi.fn();
    function Example({review}) {
      const [value,update]=useState(rows);
      return <ScriptEditor edits={{history:{rows:value},automatic:true,update,suggest,review}} locked={s=>s.shotId==="s1"} zh/>;
    }
    const ui=render(<Example/>);
    const field=screen.getByLabelText("第 1 段旁白");
    expect(screen.getByLabelText("第 2 段旁白").readOnly).toBe(true);
    field.focus();
    field.setSelectionRange(3,6);
    fireEvent.select(field);
    fireEvent.click(screen.getByRole("button",{name:"精简"}));
    expect(suggest).toHaveBeenCalledWith(expect.any(String),range);
    ui.rerender(<Example review={{changes,cost:1}}/>);
    expect(field.value).toBe(rows[0].narration);
    fireEvent.click(screen.getByRole("button",{name:"采用"}));
    expect(field.value).toBe(changes[0].updated);
    expect(screen.getByLabelText("第 2 段旁白").value).toBe(rows[1].narration);
  });
  it("lets the writer dismiss a suggestion without changing manual text",()=>{
    const update=vi.fn();
    render(<ScriptEditor edits={{history:{rows},update,review:{changes}}} locked={()=>false} zh/>);
    fireEvent.click(screen.getByRole("button",{name:"忽略"}));
    expect(update).not.toHaveBeenCalled();
    expect(screen.queryByText("采用")).toBeNull();
  });
  it("does not broaden a stale or locked selection to the full script",()=>{
    const suggest=vi.fn();
    const editor=lines=><ScriptEditor edits={{history:{rows:lines},update:vi.fn(),suggest}} locked={s=>s.shotId==="s1"} zh/>;
    const ui=render(editor(rows));
    const field=screen.getByLabelText("第 1 段旁白");
    field.focus();
    field.setSelectionRange(3,6);
    fireEvent.select(field);
    ui.rerender(editor([{...rows[0],narration:"已撤销。"},rows[1]]));
    expect(screen.getByText("精简").disabled).toBe(true);
    fireEvent.focus(screen.getByLabelText("第 2 段旁白"));
    expect(screen.getByText("改写").disabled).toBe(true);
    expect(suggest).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("选全文"));
    fireEvent.click(screen.getByText("改写"));
    expect(suggest).toHaveBeenCalledWith(expect.any(String),null);
  });
});

describe("paragraph editing",()=>{
  it("inserts, splits at the cursor, reorders, joins and deletes with stable identities",()=>{
    function Editor() {
      const [value,update]=useState(rows);
      return <ScriptEditor edits={{history:{rows:value},automatic:true,update}} locked={()=>false} zh/>;
    }
    render(<Editor/>);
    const line=n=>screen.getByLabelText("第 "+n+" 段旁白");
    const click=(action,n)=>fireEvent.click(screen.getByRole("button",{name:action+" · 第 "+n+" 段"}));
    line(1).focus();
    line(1).setSelectionRange(3,3);
    fireEvent.select(line(1));
    click("拆分",1);
    expect(line(1).value).toBe("别急，");
    expect(line(2).value).toBe("先听听这个故事。");
    click("合并下段",1);
    expect(line(1).value).toBe(rows[0].narration);
    click("新增",1);
    fireEvent.change(line(2),{target:{value:"我的具体经历。"}});
    click("上移",2);
    expect(line(1).value).toBe("我的具体经历。");
    click("下移",1);
    click("删除",2);
    expect(line(2).value).toBe(rows[1].narration);
    expect(editParagraph(rows,0,"split",{id:"s1",automatic:true})).toBeNull();
    expect(editParagraph(rows,0,"add",{id:"new",label:"新段"}).reduce((n,r)=>n+r.duration,0)).toBe(10);
  });
  it("allows grounded new paragraphs and paraphrased evidence only in a full editable draft",()=>{
    const {source}=prepareManuscript({mode:"guided",level:"auto",text:"开头。\n我在桥下等过末班车。\n雨停后，我看见了星星。"});
    const plan={manuscript:source,scenes:rows,autoDuration:true};
    const req=prepareSuggestions({...question,plan},{rows,restoreDetails:true},"恢复例子和细节");
    const scoped=prepareSuggestions({...question,plan},{rows,range},"扩写选区");
    expect(copyTool(req,plan).function.parameters.properties.changes.items.properties.after).toBeDefined();
    expect(copyTool(scoped,plan).function.parameters.properties.changes.items.properties.after).toBeUndefined();
    const reply={intent:"restore",changes:[{number:1,text:rows[0].narration,reason:"补足见闻",after:[
      {part:2,detail:"末班车",text:"我在桥底等最后一班车。",excerpt:"最后一班车"},
      {part:3,detail:"星星",text:"雨一停，我看到星星了。"},
      {part:3,detail:"雨停",text:"雨停了，我等了 99 分钟。"}]}]};
    expect(reviewSuggestions(scoped,reply,plan)).toBeNull();
    const edits=reviewSuggestions(req,reply,plan);
    expect(edits[0].after).toHaveLength(2);
    const result=applySuggestions(rows,edits,true);
    expect(result.map(s=>s.narration)).toEqual([rows[0].narration,"我在桥底等最后一班车。","雨一停，我看到星星了。",rows[1].narration]);
    expect(new Set(result.map(s=>s.shotId)).size).toBe(4);
    expect(applySuggestions(result,edits,true)).toBeNull();
    render(<ScriptEditor edits={{history:{rows:rows.slice().reverse()},review:{rows,changes:edits},automatic:true}} locked={()=>false} zh source={source}/>);
    expect(screen.getByText("采用").disabled).toBe(true);
  });
});

describe("finished shot conversation",()=>{
  const example="结尾再增加一句话，我是小Love，期待和你下次相见";
  it("asks for the layer, scopes to the last or referenced shot and preserves the old wording",()=>{
    const intent=copyIntent(example,rows);
    expect(intent).toMatchObject({index:2,operation:"append",scope:null,value:"我是小Love，期待和你下次相见"});
    expect(proposedCopy(rows[1],intent)).toBe(rows[1].narration+"我是小Love，期待和你下次相见");
    expect(copyIntent("这里增加一句话",rows,["s0"])).toMatchObject({index:1,scope:null,value:""});
    expect(copyIntent("第2镜的旁白改成“到这里结束。”",rows)).toMatchObject({index:2,scope:"voice",value:"到这里结束。"});
    expect(copyIntent("开头加一句旁白：早上好。",rows)).toMatchObject({index:1,scope:"voice",operation:"prepend",value:"早上好。"});
    expect(copyIntent("第2镜旁白改为再见，同时画面淡出",rows)).toMatchObject({index:2,scope:"both",value:"再见"});
    expect(copyIntent("润色一下旁白",rows)).toMatchObject({scope:"voice",index:null,value:""});
    expect(copyIntent("第1镜旁白改成新的文案",rows,["s1"])).toEqual({action:"invalid"});
    expect(copyIntent("第九镜增加一句话",rows)).toEqual({action:"invalid"});
    expect(copyIntent("只改画面，保留旁白",rows)).toBeNull();
    expect(copyIntent("旁白换成女声",rows)).toBeNull();
    expect(copyIntent("把字幕改成新的一句话",rows)).toBeNull();
  });
  it("allows a single retake and removes stale source and subtitle associations",()=>{
    const target={...rows[1],speaker:{id:"speaker"},voiceId:"v",sourceParts:[1,3],subtitles:[{text:"旧"}]};
    const plan={scenes:[rows[0],target]};
    const original={title:target.title,narration:target.narration,transition:"cut",composition:"auto"};
    const edit={original,shotId:"s1",description:target.description,base:target.description,narration:"最后一句。",retake:{visual:true}};
    const impact=revisionImpact(plan.scenes,edit,{recordingEnabled:true});
    expect(impact.pending).toEqual([2]);
    expect(impact.missing).toEqual([2]);
    expect(revisionImpact(plan.scenes,{...edit,original:{...original,narration:"旧版本"}})).toBeNull();
    expect(revisionImpact(plan.scenes,{...edit,transition:"slide"})).toBeNull();
    expect(revisionImpact(plan.scenes,{...edit,title:"顺带修改标题"})).toBeNull();
    expect(revisionImpact(plan.scenes,{...edit,retake:{visual:false}}).pending).toEqual([]);
    applyRevision(plan,impact,edit);
    expect(plan.scenes[0]).toBe(rows[0]);
    expect(target.narration).toBe(edit.narration);
    for (const key of ["subtitles","voiceId","speaker","sourceParts"]) expect(target[key]).toBeUndefined();
  });
  it("preserves the beginning of the new text and replaces only an unambiguous fragment",()=>{
    for (const line of ["为什么会这样？","是时候出发了。","更好的办法是先等等。","话说回来。"]) {
      expect(copyIntent("第1镜旁白改为"+line,rows).value).toBe(line);
    }
    expect(copyIntent("第1镜旁白改成更专业一点",rows).value).toBe("");
    expect(copyIntent("第1镜旁白改为“画面越来越亮了”，同时画面淡出",rows)).toMatchObject({scope:"both",value:"画面越来越亮了",visual:"同时画面淡出"});
    const edit=copyIntent("把第1镜旁白里的“故事”改为“经历”",rows);
    expect(proposedCopy(rows[0],edit)).toBe("别急，先听听这个经历。");
    expect(proposedCopy(rows[0],copyIntent("把旁白里的 故事 改为 经历",rows))).toBe("别急，先听听这个经历。");
    expect(proposedCopy(rows[1],edit)).toBe(rows[1].narration);
    expect(proposedCopy({narration:"故事，故事。"},edit)).toBe("故事，故事。");
  });
  it("separates drawing notes from spoken copy in either order",()=>{
    expect(copyIntent("第2镜画面改成夜景，旁白改为“已经天黑了。”",rows)).toMatchObject({
      index:2,scope:"both",value:"已经天黑了。",visual:"第2镜画面改成夜景"
    });
    expect(copyIntent("修改旁白为为什么呢？",rows,["s0"])).toMatchObject({index:1,scope:"voice",value:"为什么呢？"});
    expect(copyIntent("第2镜加一句解说：新的一年到了。",rows)).toMatchObject({index:2,scope:"voice",value:"新的一年到了。"});
    expect(copyIntent("Add a line at the end: See you next time",rows)).toMatchObject({index:2,value:"See you next time"});
    expect(copyIntent("Change narration to Why now?",rows,["s0"])).toMatchObject({index:1,scope:"voice",value:"Why now?"});
  });
  it("shows the original and revised wording and requires a choice before the quote",()=>{
    const submit=vi.fn();
    render(<ChatShotEdit intent={copyIntent(example,rows)} file={{scenes:rows}} run={{usage:{}}} submit={submit} zh/>);
    expect(submit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("只改旁白"));
    expect(screen.getByLabelText("修改后的完整旁白").value).toContain("我是小Love");
    expect(submit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("试听并核价"));
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({scene:rows[1],choice:"voice",text:rows[1].narration+"我是小Love，期待和你下次相见"}));
  });
  it("never offers a shot-only replacement on a whole recording",()=>{
    render(<ChatShotEdit intent={copyIntent(example,rows)} file={{scenes:rows,speechAsset:"full"}} run={{usage:{}}} zh/>);
    fireEvent.click(screen.getByText("只改旁白"));
    expect(screen.getByRole("alert").textContent).toContain("整轨录音");
    expect(screen.getByText("试听并核价").disabled).toBe(true);
  });
});
