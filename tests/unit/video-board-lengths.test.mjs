import {describe,expect,it} from "vitest";
import {applyNarration} from "../../src/lib/domain/studio/narration-workflow.js";
import {writingIssue} from "../../src/lib/domain/studio/animation-agent-trace.js";
import {HANDOFF_LIMIT,SHOT_TEXT_LIMIT,joinScript} from "../../src/lib/video/shot-plan.js";
import {SPEC_FILE} from "../../src/lib/video/film-spec.js";

const plan=()=>({title:"水坝怎样发电",genre:"science",scenes:[
  {title:"拦水",narration:"水坝先把河水拦住。",duration:5,description:"河谷里的大坝"},
  {title:"发电",narration:"水流推动水轮机发电。",duration:6,description:"水轮机转动"},
],writing:{stage:"board",input:{},meta:{}}});
const ctx={sessionId:"session",request:"水坝怎样发电",followups:[],sound:{}};
const shot=(number,extra={})=>({number,visualSummary:"河水被坝体挡住，水位慢慢升高。",animation:"0 秒水面平静，2 秒后水位上升到坝顶。",handoff:"水位停在坝顶。",...extra});
const stage=args=>applyNarration(plan(),"stage_narration",args,ctx);
const saved=out=>JSON.parse(out.changes.get(SPEC_FILE));
const refusal=args=>{
  try { stage(args); }
  catch (error) { return error.message; }
  return "";
};

describe("storyboard text length is guidance",()=>{
  it("keeps every word of a direction far beyond the suggested size",()=>{
    const animation="水".repeat(1500),visualSummary="坝".repeat(1200),handoff="停".repeat(300),style="墨".repeat(900);
    const next=saved(stage({style,scenes:[shot(1,{animation,visualSummary,handoff}),shot(2)]}));
    expect(next.scenes[0]).toMatchObject({animation,description:visualSummary,handoff});
    expect(next.style).toBe(style);
    expect(next.writing.stage).toBe("done");
  });
  it("names the paragraph and the missing field",()=>{
    expect(refusal({style:"水墨",scenes:[shot(1,{animation:""})]})).toMatch(/^Paragraph 1: animation is missing/);
    expect(refusal({style:"水墨",scenes:[shot(1,{visualSummary:undefined})]})).toMatch(/^Paragraph 1: visualSummary is missing/);
    expect(refusal({style:"水墨",scenes:[shot(1,{handoff:7})]})).toMatch(/^Paragraph 1: handoff is missing/);
    expect(refusal({scenes:[shot(1)]})).toMatch(/^Style is missing/);
    expect(refusal({style:"水墨",scenes:[shot(2)]})).toBe("Start at paragraph 1. The entry received is numbered 2.");
  });
  it("refuses only a runaway reply, and says how long it was",()=>{
    expect(refusal({style:"水墨",scenes:[shot(1,{animation:"水".repeat(SHOT_TEXT_LIMIT+1)})]}))
      .toBe("Paragraph 1: animation has "+(SHOT_TEXT_LIMIT+1)+" characters. Keep it under "+SHOT_TEXT_LIMIT+".");
    expect(refusal({style:"水墨",scenes:[shot(1,{handoff:"停".repeat(HANDOFF_LIMIT+1)})]})).toMatch(/^Paragraph 1: handoff has 501 characters/);
    expect(refusal({style:"墨".repeat(SHOT_TEXT_LIMIT+1),scenes:[shot(1)]})).toMatch(/^Style has 2001 characters/);
  });
  it("saves the paragraphs before a bad one, so the next call continues there",()=>{
    const next=saved(stage({style:"水墨",scenes:[shot(1),shot(2,{animation:""})]}));
    expect(next.scenes[0].animation).toBe(shot(1).animation);
    expect(next.writing).toMatchObject({stage:"board",next:2});
  });
  it("records which field was refused without storing its text",()=>{
    expect(writingIssue("Paragraph 3: animation is missing. Supply visualSummary, animation and handoff as text for this paragraph.")).toBe("board_animation");
    expect(writingIssue("Paragraph 3: animation has 2450 characters. Keep it under 2000.")).toBe("board_animation_long");
    expect(writingIssue("Paragraph 12: visualSummary is missing usable text. Rewrite it as plain text.")).toBe("board_summary");
    expect(writingIssue("Paragraph 1: handoff has 501 characters. Keep it under 500.")).toBe("board_handoff_long");
    expect(writingIssue("Style is missing. Supply style: one coherent art style for the whole film.")).toBe("board_style");
    expect(writingIssue("Style has 2001 characters. Keep it under 2000.")).toBe("board_style_long");
    expect(writingIssue("Start at paragraph 4. The entry received is numbered 6.")).toBe("board_order");
    expect(writingIssue("Supply a consecutive batch of remaining shots.")).toBe("script_board");
  });
  it("merges two shots whose directions are longer than the old 500 character bound",()=>{
    const a={title:"一",narration:"前半句。",description:"坝".repeat(450),duration:3},b={title:"二",narration:"后半句。",description:"水".repeat(450),duration:3};
    expect(joinScript(a,b).description).toHaveLength(901);
    expect(joinScript({...a,description:"坝".repeat(SHOT_TEXT_LIMIT)},b)).toBeNull();
  });
});
