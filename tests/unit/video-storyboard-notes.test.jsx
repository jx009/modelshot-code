// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import ManuscriptInput from "../../src/components/video/ManuscriptInput.jsx";
import ManuscriptReview from "../../src/components/animation/ManuscriptReview.jsx";
import ScriptEditor from "../../src/components/animation/ScriptEditor.jsx";
import {animationBrief} from "../../src/components/video/animation-creation.js";
import {prepareManuscript} from "../../src/lib/video/manuscript.js";
import {sourceDraft} from "../../src/lib/video/writing-brief.js";
import {brief as timed,copy,pictures,times} from "../fixtures/timed-storyboard.mjs";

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
});
