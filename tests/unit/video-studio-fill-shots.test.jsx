// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {fillableShots} from "../../src/lib/video/production-revision.js";
import ProductionCard from "../../src/components/animation/ProductionCard";
import DirectorBoard from "../../src/components/animation/DirectorBoard";
import TimelineClips from "../../src/components/animation/TimelineClips";

vi.mock("../../src/components/animation/AnimationTimeline",()=>({Poster:()=>null}));
vi.mock("../../src/components/animation/ShotSketch",()=>({default:()=>null}));
vi.mock("../../src/components/animation/ShotFields",()=>({default:()=>null,ShotToolbar:()=>null}));
afterEach(cleanup);

const session={kind:"html",ratio:"16:9",duration:60,messages:[{text:"历史讲解"}]};
const run={version:1,status:"failed",errorCode:"ANIMATION_STEP_LIMIT",usage:{speech:true,pendingVisuals:[]}};
const scenes=Array.from({length:9},(_,i)=>({index:i+1,shotId:`s${i+1}`,title:`镜头 ${i+1}`,description:"画面",narration:"文稿",
  start:i*6.75,duration:i===8?6:6.75,ready:i<8,voiceId:`take${i}`}));
const file={mode:"scenes",scenes,sources:Object.fromEntries(scenes.slice(0,8).map(s=>[`scenes/${s.index}.json`,"{}"]))};
const fill={shots:fillableShots(run,file),selected:[]};

it("offers the same isolated ninth shot from the progress card and its draft without a playable preview",()=>{
  const startFill=vi.fn(),selectShot=vi.fn();
  const props={session,run,file,fill,startFill,zh:true};
  render(<><ProductionCard {...props}/><DirectorBoard {...props} scenes={scenes} selectShot={selectShot} selectReady={false}/></>);
  expect(screen.getByText("只差第 9 镜画面")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"选中"}));
  expect(selectShot).toHaveBeenCalledWith(9,"pick");
  fireEvent.click(screen.getByRole("button",{name:"只生成第 9 镜画面"}));
  fireEvent.click(screen.getByRole("button",{name:"只补第 9 镜画面"}));
  expect(startFill.mock.calls).toEqual([[[scenes[8]]],[[scenes[8]]]]);
  expect(screen.queryByRole("button",{name:"继续制作"})).toBeNull();
});

it("selects a pending clip without seeking into a missing visual",()=>{
  const seek=vi.fn(),onSelectScene=vi.fn();
  render(<TimelineClips scenes={[{...scenes[8],fillable:true}]} total={60} zh seek={seek} onSelectScene={onSelectScene}/>);
  fireEvent.click(screen.getByRole("button",{name:/缺失，可补生成/}));
  expect(onSelectScene).toHaveBeenCalledWith(9,"pick");
  expect(seek).not.toHaveBeenCalled();
});
