// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import ManuscriptInput from "../../src/components/video/ManuscriptInput.jsx";
import ManuscriptReview from "../../src/components/animation/ManuscriptReview.jsx";
import DirectorBoard from "../../src/components/animation/DirectorBoard.jsx";
import ScriptEditor from "../../src/components/animation/ScriptEditor.jsx";
import {animationBrief} from "../../src/components/video/animation-creation.js";
import {prepareManuscript} from "../../src/lib/video/manuscript.js";
import {sourceDraft} from "../../src/lib/video/writing-brief.js";
import {brief as timed,copy,pictures,rules,times} from "../fixtures/timed-storyboard.mjs";

vi.mock("../../src/components/animation/AnimationTimeline",()=>({Poster:()=>null}));
afterEach(cleanup);
function input(draft,zh=true) {
  const edit=vi.fn();
  render(<ManuscriptInput brief={animationBrief("html",draft,null,[],zh)} zh={zh} edit={edit} setReading={vi.fn()}><textarea aria-label="brief"/></ManuscriptInput>);
  return edit;
}
const note=()=>screen.queryByRole("status")?.textContent;

describe("storyboard notes while writing the request",()=>{
  it("says that pictures are not read and times are a guide",()=>{
    input({prompt:timed,writing:"auto"});
    expect(note()).toBe("已识别 6 段分镜。AI 会分清画面和旁白，画面说明不会念出来。时间只作参考，镜头长度跟着配音走。");
    cleanup();
    input(sourceDraft({prompt:""},copy.join("\n"),timed),false);
    expect(note()).toContain("6 storyboard cues found");
    cleanup();
    input({prompt:"镜头1\n画面：面团\n镜头2\n画面：面包",writing:"auto"});
    expect(note()).toBe("已识别 2 段分镜。AI 会分清画面和旁白，画面说明不会念出来。");
  });
  it.each(["讲讲面团为什么会变大，50秒左右","每个镜头4-6秒，总时长30-60秒"])("stays quiet for %s",prompt=>{
    input({prompt,writing:"auto"});
    expect(note()).toBeUndefined();
  });
  it("warns before a verbatim mode reads the pictures aloud, and offers the automatic one",()=>{
    const edit=input(sourceDraft({prompt:""},timed,"暖色调","稿件.txt","exact"));
    expect(note()).toContain("当前方式会把画面说明和时间也念出来。");
    fireEvent.click(screen.getByRole("button",{name:"切换到「按要求写稿」"}));
    expect(edit).toHaveBeenCalledWith(expect.objectContaining({writing:"auto",prompt:"暖色调\n旁白逐字照原稿念，不改字。",
      manuscript:expect.objectContaining({mode:"guided",level:"auto",text:timed,name:"稿件.txt"})}));
  });
});

describe("the author's pictures at review",()=>{
  const cues=pictures.map((picture,i)=>({id:i+1,at:times[i].join("–")+"秒",start:times[i][0],end:times[i][1],picture}));
  const scenes=copy.map((narration,i)=>({shotId:"s"+i,title:narration.slice(0,20),description:pictures[i],narration,duration:5,transition:"cut",sourceParts:[i+1],storyCue:{ids:[i+1]}}));
  const show=(rows,original=scenes)=>render(<ScriptEditor edits={{history:{rows},automatic:true,suggest:vi.fn()}} locked={()=>false} originals={new Map(original.map(row=>[row.shotId,row]))} zh/>).container;
  it("shows each picture above its words, and names one picture that spans two paragraphs",()=>{
    const notes=rows=>[...show(rows).querySelectorAll(".vs-script-picture")].map(node=>node.textContent);
    expect(notes(scenes)).toEqual(pictures.map(text=>"画面 · "+text));
    cleanup();
    expect(notes([scenes[0],{...scenes[1],shotId:"copy",description:pictures[0]},scenes[2]])).toEqual(["画面 · "+pictures[0],"画面 · 接上一段，同一个画面","画面 · "+pictures[2]]);
    cleanup();
    const plain=scenes.map(({storyCue,...row})=>({...row,intent:String(storyCue.ids)}));
    expect(show(plain,plain).querySelector(".vs-script-picture")).toBeNull();
  });
  it("lists the storyboard apart from the article",()=>{
    const {source}=prepareManuscript({mode:"guided",level:"auto",text:copy.join("\n")});
    render(<ManuscriptReview zh scenes={scenes} plan={{scenes,manuscript:{...source,editorial:{treatment:"adapt"}},writing:{stage:"approval",meta:{brief:"左上角留空",storyboard:{cues:[...cues,{id:0,start:50,end:60}]}}}}}/>);
    expect(screen.getByText("分镜说明 · 只用于画面，不朗读").parentElement.querySelectorAll(".ms-original")).toHaveLength(6);
    expect(screen.getByText("4–12秒 · "+pictures[1])).toBeTruthy();
  });
  it("keeps the source and current narration separate and flags edited passages",()=>{
    const {source}=prepareManuscript({mode:"guided",level:"auto",text:copy.join("\n")});
    const manuscript={...source,editorial:{treatment:"adapt",intent:"以发酵过程为主线。"}};
    const edited=[scenes[0],{...scenes[1],narration:"这是改过的第二句。"}];
    render(<ManuscriptReview zh scenes={edited} plan={{scenes,manuscript,writing:{stage:"approval",meta:{brief:rules}}}}/>);
    fireEvent.click(screen.getByText("对照原文"));
    expect(screen.getByText("创作要求 · 不朗读").nextElementSibling.textContent).toBe(rules);
    expect(screen.getByText("改编思路").nextElementSibling.textContent).toBe(manuscript.editorial.intent);
    expect(screen.getAllByText("原文段落")[0].nextElementSibling.textContent).toContain(copy[0]);
    expect(screen.getAllByText("原文段落")[1].nextElementSibling.textContent).toBe("已编辑，请重新核对");
    expect(screen.getAllByText("当前解说词")[1].nextElementSibling.textContent).toBe(edited[1].narration);
  });
});

describe("reading the storyboard",()=>{
  const text="按照原稿和已经拍好的素材讲清楚面团发酵要看哪些变化，保留原文中的温度。";
  const session={name:text.slice(0,24),messages:[{text}],ratio:"16:9",duration:218.283};
  const beats=copy.map((line,i)=>({point:`发酵要点 ${i+1}`,proof:pictures[i],line:i===0?line:""}));
  const story={question:"怎样判断面团发好了？",thread:"按时间观察面团的变化。",takeaway:"看体积和回弹。",coverage:["温度","湿度"],beats};
  const plan={story,scenes:[],partial:true};
  const props={session,plan,scenes:[],zh:true,run:{id:"first",usage:{}}};
  it("separates the overview, spoken draft and visuals, preserving expanded beats through a progress update",()=>{
    const {rerender}=render(<DirectorBoard {...props}/>);
    expect(screen.getByRole("heading",{name:story.question})).toBeTruthy();
    expect(screen.getByText("03:38.3")).toBeTruthy();
    expect(screen.getByText("叙事主线").nextElementSibling.textContent).toBe(story.thread);
    expect(screen.getByText("核心结论").nextElementSibling.textContent).toBe(story.takeaway);
    expect(screen.getByText("旁白草稿").nextElementSibling.textContent).toBe(copy[0]);
    const second=screen.getByRole("button",{name:/发酵要点 2/});
    const content=document.getElementById(second.getAttribute("aria-controls"));
    expect(content.hidden).toBe(true);
    fireEvent.click(second);
    expect(content.textContent).toContain(pictures[1]);
    expect(content.textContent).not.toContain("旁白草稿");
    rerender(<DirectorBoard {...props} run={{...props.run,progress:{ready:1}}} plan={{...plan,story:{...story}}}/>);
    expect(second.closest("details").open).toBe(true);
    expect(screen.getByRole("button",{name:/发酵要点 2/}).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button",{name:"展开全部"}));
    expect(screen.getAllByRole("button",{expanded:true})).toHaveLength(beats.length);
    fireEvent.click(screen.getByRole("button",{name:"收起全部"}));
    expect(screen.getAllByRole("button",{expanded:false})).toHaveLength(beats.length);
    expect(screen.getByText(story.takeaway)).toBeTruthy();
  });
  it("shows the saved draft under its own beat before shots exist, keeping paragraph breaks",()=>{
    const writing={stage:"review",meta:{title:"面团发酵的秘密"},
      paragraphs:[{beat:1,text:copy[0]},{beat:1,text:copy[1]},{beat:2,text:copy[2]}]};
    const draft={scenes:[],story:{...story,beats:beats.map(({point,proof})=>({point,proof}))},writing};
    render(<DirectorBoard {...props} plan={null} file={{sources:{"spec.json":JSON.stringify(draft)}}}/>);
    expect(screen.getByRole("heading",{name:writing.meta.title})).toBeTruthy();
    const first=screen.getByRole("button",{name:/发酵要点 1/}).nextElementSibling;
    expect([...first.querySelectorAll("p")].map(p=>p.textContent)).toEqual(copy.slice(0,2));
    const second=screen.getByRole("button",{name:/发酵要点 2/});
    fireEvent.click(second);
    expect(second.nextElementSibling.querySelector("p").textContent).toBe(copy[2]);
    expect(second.nextElementSibling.textContent).toContain(pictures[1]);
  });
  it("keeps a named project's heading and shows short outlines in full",()=>{
    render(<DirectorBoard {...props} zh={false} session={{...session,name:"My recipe"}}
      plan={{...plan,story:{...story,beats:beats.slice(0,2)}}}/>);
    expect(screen.getByRole("heading",{name:"My recipe"})).toBeTruthy();
    expect(screen.getByText("Key question").nextElementSibling.textContent).toBe(story.question);
    expect(screen.getAllByRole("button",{expanded:true})).toHaveLength(2);
    expect(screen.getByRole("button",{name:"Collapse all"})).toBeTruthy();
  });
});
