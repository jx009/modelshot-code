import {afterEach,describe,expect,it,vi} from "vitest";
import {outsideScript,readTimedScript} from "../../src/lib/video/timed-script.js";
import {alignCues,beatCues,cueParts,pictureNotes,plannedTimes,shareCues,splitNotes,wholeFilm} from "../../src/lib/video/script-cues.js";
import {directBrief} from "../../src/lib/video/animation-director.js";
import {board,brief,copy,pictures,rules,times} from "../fixtures/timed-storyboard.mjs";

const read=text=>readTimedScript(text)?.cues.map(cue=>[cue.start,cue.end,cue.picture,...(cue.speech?[cue.speech]:[])]);

describe("recognizing a hand-written storyboard",()=>{
  it.each([["separate lines","\n"],["Windows line endings","\r\n"],["one long line",""]])("separates pictures, rough times and general directions from %s",(_,gap)=>{
    const text=[rules,...board].join(gap);
    const script=readTimedScript(text);
    expect(script.cues.map(cue=>[cue.start,cue.end])).toEqual(times);
    expect(script.cues.map(cue=>cue.picture+(cue.picture.endsWith("。")?"":"。"))).toEqual(pictures);
    expect(script).toMatchObject({kind:"visual",timed:true,scripted:false,stated:50});
    expect(outsideScript(text,script).replace(/\s+/gu,"")).toBe(rules.replace(/\s+/gu,""));
  });
  it("leaves a manuscript below the last cue out of the storyboard",()=>{
    const copy="原稿：\n一团面，放着放着怎么就变大了？\n先看这一秒。";
    const text=[rules,...board,"",copy].join("\n"),script=readTimedScript(text);
    expect(script.cues.at(-1).picture).toBe(pictures.at(-1).slice(0,-1)+"。");
    expect(outsideScript(text,script)).toBe(rules+"\n\n"+copy);
  });
  it.each([
    ["labelled blocks","做一条产品视频，风格明亮。\n\n【镜头1】0-5秒\n画面：杯子特写\n旁白：第一口冰水，你喝对了吗？\n\n【镜头2】5-15秒\n画面：手拿起杯子\n旁白：无",
      [[0,5,"杯子特写","第一口冰水，你喝对了吗？"],[5,15,"手拿起杯子"]]],
    ["quoted narration","**镜头1（0-3秒）**\n- **画面**：城市夜景\n- **旁白**：“这座城市，从不睡觉。”\n\n**镜头2（3-8秒）**\n- **画面**：便利店门口\n- **旁白**：“总有人醒着。”",
      [[0,3,"城市夜景","这座城市，从不睡觉。"],[3,8,"便利店门口","总有人醒着。"]]],
    ["labels in one line","0-3秒：画面：产品外观，旁白：“你好，我是新品。”，字幕：新品上市\n3-8秒：画面：细节特写，旁白：“看看这个细节。”",
      [[0,3,"产品外观\n字幕：新品上市","你好，我是新品。"],[3,8,"细节特写","看看这个细节。"]]],
    ["a running sentence","竖版短片，0-3秒展示外观，3-8秒展示细节，8-15秒展示使用场景。整体风格明亮。",
      [[0,3,"展示外观"],[3,8,"展示细节"],[8,15,"展示使用场景。"]]],
    ["a Markdown table","| 时间 | 画面 | 旁白 |\n|---|---|---|\n| 0-4 | 面团 | 它会变大吗？ |\n| 4-12 | 剖面 | 先看这一秒。 |\n| 12-20 | 气泡长大 |  |",
      [[0,4,"面团","它会变大吗？"],[4,12,"剖面","先看这一秒。"],[12,20,"气泡长大"]]],
    ["a pasted Word table","镜号\n时间\n画面\n旁白\n1\n0-4秒\n面团\n它会变大吗？\n2\n4-12秒\n剖面\n先看这一秒。\n3\n12-20秒\n气泡长大\n气从酵母里来。",
      [[0,4,"面团","它会变大吗？"],[4,12,"剖面","先看这一秒。"],[12,20,"气泡长大","气从酵母里来。"]]],
    ["clock times","[00:00-00:05] 城市航拍\n[00:05-00:12] 人群特写\n[00:12-01:02] 日落",[[0,5,"城市航拍"],[5,12,"人群特写"],[12,62,"日落"]]],
    ["shot lengths","镜头1（3秒）：产品特写\n镜头2（5秒）：手部动作\n镜头3（4秒）：logo 定格",[[0,3,"产品特写"],[3,8,"手部动作"],[8,12,"logo 定格"]]],
    ["English","Make a 20s ad.\n0-5s: Close-up of the bottle. VO: \"Meet the new bottle.\"\n5-12s: Hands open the lid. VO: \"It opens with one touch.\"\n12-20s: Logo on white.",
      [[0,5,"Close-up of the bottle.","Meet the new bottle."],[5,12,"Hands open the lid.","It opens with one touch."],[12,20,"Logo on white."]]],
    ["Chinese numerals","零到四秒，海面日出。四到十秒，渔船出港。十到二十秒，收网。",[[0,4,"海面日出。"],[4,10,"渔船出港。"],[10,20,"收网。"]]],
    ["bare ranges","0-4 日出\n4-10 出港\n10-20 收网",[[0,4,"日出"],[4,10,"出港"],[10,20,"收网"]]],
    ["an opening and an ending","前3秒展示logo，3-8秒展示细节，8-15秒展示场景，最后5秒定格二维码。",[[0,3,"展示logo"],[3,8,"展示细节"],[8,15,"展示场景"],[15,20,"定格二维码。"]]],
  ])("reads %s",(_,text,cues)=>expect(read(text)).toEqual(cues));
  it("leaves the final word on unlabelled lines to the planner",()=>{
    expect(readTimedScript("00:00 大家好，今天聊聊面团。\n00:05 它不是被吹大的。\n00:12 气来自酵母。").kind).toBe("spoken");
    expect(readTimedScript("场景一：办公。我们每天要写很多文档。\n场景二：出行。路上也能听。").kind).toBe("none");
  });
  it.each(["每个镜头4-6秒，总时长30-60秒，节奏明快。","开头停留2-3秒，然后慢慢推进。","0-3 岁：陪伴\n3-6 岁：社交\n6-12 岁：上学","做一个60秒的视频，讲清楚下雨的原理。",
    "价格从10-20元涨到20-30元，再到30-50元。","6:00-7:00 晨跑\n7:00-8:00 早餐\n8:00-9:00 上班","前3秒要抓住眼球，最后5秒放二维码，全片30秒。","镜头1和镜头2之间用淡入淡出，镜头2要慢。",
    "1\n00:00:00,000 --> 00:00:04,000\n大家好\n\n2\n00:00:04,000 --> 00:00:08,000\n再见\n\n3\n00:00:08,000 --> 00:00:12,000\n下次见"
  ])("does not mistake ordinary text for a storyboard: %s",text=>{
    expect(readTimedScript(text)).toBeNull();
  });
  it("stays responsive on long text full of numbers",()=>{
    const started=performance.now();
    for (const piece of ["1-2-3-4-5-","2026-12-23到2026-12-24 ","0-4秒 "]) readTimedScript(piece.repeat(Math.ceil(64000/piece.length)));
    expect(performance.now()-started).toBeLessThan(4000);
  });
  it("treats the seconds as a guide, and still honors a length without a storyboard",()=>{
    expect(directBrief(brief).requested).toBeNull();
    expect(directBrief(rules).requested).toBe(50);
  });
});

describe("a browser without lookbehind",()=>{
  afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
  it("still loads the input box, and only leaves out the note",async()=>{
    const Native=RegExp;
    vi.stubGlobal("RegExp",function(source,flags) {
      if (/\(\?<[=!]/u.test(source)) throw new SyntaxError("Invalid regular expression: invalid group specifier name");
      return new Native(source,flags);
    });
    vi.resetModules();
    const older=await import("../../src/lib/video/timed-script.js");
    expect(older.readTimedScript(brief)).toBeNull();
    expect(readTimedScript(brief).cues).toHaveLength(6);
  });
});

describe("matching pictures with the narration",()=>{
  const script=readTimedScript(brief),{cues}=script;
  it("pairs equal counts and otherwise compares running length, always in order",()=>{
    expect(alignCues(cues,copy.map(()=>1))).toEqual([[1],[2],[3],[4],[5],[6]]);
    expect(alignCues(cues,[1,2,2]).flat()).toEqual([1,2,3,4,5,6]);
    const spread=alignCues(cues,Array(11).fill(1)).flat();
    expect([...new Set(spread)]).toEqual([1,2,3,4,5,6]);
    expect(spread).toEqual([...spread].sort((a,b)=>a-b));
  });
  it.each([["paragraphs","\n\n"],["a single paragraph",""]])("cuts %s where the picture changes without touching a character",(_,gap)=>{
    const text=copy.join(gap),{parts,links}=cueParts(text,cues);
    expect(parts.map(part=>text.slice(part.start,part.end)).join("")).toBe(text);
    expect([...new Set(links.flat())]).toEqual([1,2,3,4,5,6]);
    if (gap) expect(links).toEqual([[1],[2],[3],[4],[5],[6]]);
    const starts=Object.fromEntries(copy.map((line,i)=>[i+1,text.indexOf(line)]));
    expect(cueParts(text,cues,{starts}).parts.map(part=>text.slice(part.start,part.end).trim())).toEqual(copy);
    expect(cueParts(text,cues,{capacity:2})).toBeNull();
  });
  it("fills the cues a planner skipped and drops an order that runs backwards",()=>{
    expect(beatCues([{cue:1},{},{cue:4},{cue:6}],cues)).toEqual([[1],[2,3],[4,5],[6]]);
    expect(beatCues([{cue:4},{cue:2}],cues)).toBeUndefined();
    expect(beatCues([{},{}],cues)).toBeUndefined();
  });
  it("shares one picture between shots, and keeps the note through later splits",()=>{
    const notes=pictureNotes(cues,shareCues(cues,[[1],[1],[2,3],[4]]));
    expect(notes.map(note=>note.cue)).toEqual([{ids:[1],part:1,of:2},{ids:[1],part:2,of:2},{ids:[2,3]},{ids:[4]}]);
    expect(notes[2].picture).toBe(cues[1].picture+"\n"+cues[2].picture);
    const rows=[...notes,notes[2]].map(({picture,cue})=>({description:picture,storyCue:cue,authorVisual:true}));
    rows.splice(3,1);
    splitNotes(rows);
    expect(rows.map(row=>row.storyCue)).toEqual([{ids:[1],part:1,of:2},{ids:[1],part:2,of:2},{ids:[2,3],part:1,of:2},{ids:[2,3],part:2,of:2}]);
    expect(rows.some(row=>row.authorVisual)).toBe(false);
    rows.pop();
    splitNotes(rows);
    expect(rows.at(-1)).toMatchObject({storyCue:{ids:[2,3]},authorVisual:true});
  });
  it("leaves time outside a partial storyboard open",()=>{
    const partial=readTimedScript("60秒短片。20-30秒展示剖面\n30-40秒气泡变大\n40-45秒定格");
    expect(wholeFilm(partial).map(cue=>[cue.id,cue.start,cue.end])).toEqual([[0,0,20],[1,20,30],[2,30,40],[3,40,45],[0,45,60]]);
    expect(wholeFilm(script)).toHaveLength(6);
  });
  it("uses the author's plan as the clock only when nothing is spoken",()=>{
    const links=cues.map(cue=>[cue.id]);
    expect(plannedTimes(cues,links,cues.map(()=>1))).toEqual([4,8,11,12,9,6]);
    expect(plannedTimes(cues,links,[6,1,1,1,1,1])[0]).toBe(6);
    expect(plannedTimes(cues,links,cues.map(()=>1),25)).toEqual([2,4,5.5,6,4.5,3]);
    expect(plannedTimes(readTimedScript("镜头1\n画面：面团\n镜头2\n画面：面包").cues,[[1],[2]],[1,1])).toBeUndefined();
  });
});
