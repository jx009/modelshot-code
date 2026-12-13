import {describe,it,expect,vi} from "vitest";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {filmTemplates,filmImage,recipeDraft} from "../../src/lib/video/film-templates.js";
import {compileFilm} from "../../src/lib/video/film-art.js";
import {filmCatalog} from "../../src/lib/domain/studio/film-catalog.js";
import {checkProject,MANIFEST,scenePath,applyToolCalls} from "../../src/lib/domain/studio/animation-project.js";
import {sendOnEnter} from "../../src/lib/video/composer-keys.js";
import {cutScript,joinScript,editableShots,moveShot,editHistory,travelHistory,planProblem} from "../../src/lib/video/shot-plan.js";
import {shotCaptions,validCaptions,subtitleFile} from "../../src/lib/video/animation-director.js";
import {speechPublished,speechFingerprint} from "../../src/lib/domain/studio/speech-proof.js";
import {chooseSpeech,speechReady} from "../../src/lib/video/speech-selection.js";
import {synthesizeSpeech} from "../../src/lib/domain/studio/voice.js";
import {canvasSize} from "../../src/lib/domain/studio/animation-templates.js";
import {cameraLayout} from "../../src/lib/video/reframe.js";

const shot={title:"Timeline",description:"Parallel lines",duration:6,narration:"先后，也有并存。"};

describe("V01 / V02: public recipes",()=>{
  it("never fills an empty or revoked catalog with unreviewed works",async()=>{
    const first=filmTemplates[0];
    const db={filmListing:{findMany:async()=>[{id:first.id,version:first.version,approved:true,published:false}]}};
    expect(await filmCatalog(db)).toEqual([]);
    expect(await filmCatalog(db,true)).toHaveLength(filmTemplates.length);
    expect(new Set(filmTemplates.map(t=>t.id)).size).toBe(filmTemplates.length);
  });
  it.each(filmTemplates)("validates both compiled versions of $id and all their local dependencies",item=>{
    for(const zh of [true,false]) {
      const files=new Map(),film=compileFilm(item,zh);
      if(film.svg) files.set("animation.svg",film.svg);
      else {
        files.set(MANIFEST,JSON.stringify({scenes:film.scenes}));
        film.parts.forEach((part,i)=>files.set(scenePath(i+1),JSON.stringify(part)));
      }
      expect(()=>checkProject({kind:item.kind,promptDuration:item.duration},files)).not.toThrow();
      expect(Object.keys(recipeDraft(item,zh,true)).sort()).toEqual(["direction","style"]);
    }
    for(const path of [filmImage(item.id,"art"),filmImage(item.id,"art",true),filmImage(item.id,"icon")]) {
      if(path) expect(readFileSync(join(process.cwd(),"public",path)).length).toBeGreaterThan(0);
    }
  });
});

describe("V05 / V08: stable shot editing",()=>{
  it("retains the original shot identity across move, undo, redo and split",()=>{
    const rows=editableShots(Array.from({length:9},()=>shot));
    const moved=moveShot(rows,rows[6].shotId,2);
    expect(moved[2]).toBe(rows[6]);
    const state=editHistory({past:[],rows,future:[]},moved);
    const undo=travelHistory(state,true);
    expect(undo.rows).toEqual(rows);
    expect(travelHistory(undo,false).rows).toEqual(moved);
    const [left,right]=cutScript(rows[6],"second-half");
    expect(joinScript(left,right)).toMatchObject({shotId:rows[6].shotId,duration:6});
    expect(planProblem([left,left])).toBe("identity");
    expect(planProblem([{...left,duration:.5}])).toBe("duration");
  });
  it("will not change the score even when the visual revision includes a replacement score",()=>{
    const part={html:'<p class="label">Hello</p>',css:"",tracks:[{target:".label",start:0,duration:1,from:{opacity:.1},to:{opacity:1}}],score:[{sound:"bell",start:0,duration:.2,gain:.3}]};
    const files=new Map([[MANIFEST,JSON.stringify({scenes:[shot]})],[scenePath(1),JSON.stringify(part)]]);
    const call={id:"change",function:{name:"write_scene",arguments:JSON.stringify({...part,index:1,html:'<p class="label">New</p>',score:[]})}};
    const result=applyToolCalls({kind:"html",visualOnly:true,autoSound:true,promptDuration:6},{tool_calls:[call]},files,false,false,1);
    expect(JSON.parse(result.changes.get(scenePath(1))).score).toEqual(part.score);
  });
  it("uses one scale factor and honors the original coordinates",()=>{
    const frame={ratio:"9:16",source:"16:9",fit:"contain",zoom:1,x:50,y:50};
    const layout=cameraLayout(frame,false,canvasSize);
    expect(layout.scale*layout.w).toBe(720);
    expect(layout.top*2+layout.scale*layout.h).toBe(1280);
    expect(cameraLayout({...frame,fit:"cover"},false,canvasSize).left).toBeLessThan(0);
  });
});

it("V09: IME composition, held keys and shift-newlines are not submissions",()=>{
  const submit=vi.fn(),base={currentTarget:{},key:"Enter",preventDefault:vi.fn()};
  for(const attrs of [{nativeEvent:{isComposing:true}},{keyCode:229},{repeat:true},{shiftKey:true},{defaultPrevented:true},{}])sendOnEnter({...base,...attrs},submit);
  expect(submit).toHaveBeenCalledTimes(1);
});

it("V10: manual caption timing and script remain independent after reordering",()=>{
  const subtitles=[{start:1,end:3,text:"手动字幕"}];
  const edited={...shot,subtitles};
  expect(shotCaptions(edited,1280)).toEqual(subtitles);
  expect(subtitleFile([shot,edited],1280)).toContain("00:00:07,000 --> 00:00:09,000\n手动字幕");
  expect(edited.narration).toBe(shot.narration);
  expect(validCaptions([...subtitles,...subtitles],6)).toBe(false);
  expect(validCaptions(subtitles,2)).toBe(false);
});

it("V11: switching voice service, version or key invalidates approval; a new quote cannot reuse consent",()=>{
  const kind="openai",cfg={model:"test",apiKeyEnc:"fixture-1",baseURL:"https://example.invalid",voiceOptions:{voices:[{id:"a",label:"A"}]}};
  const proof={id:"test",voice:"a",approved:true,fingerprint:speechFingerprint(kind,cfg,"a")};
  cfg.speechProofs=[proof];
  expect(speechPublished(kind,cfg)).toBe(true);
  for (const change of [{apiKeyEnc:"fixture-2"},{model:"other"},{voiceOptions:{...cfg.voiceOptions,version:"v2"}},{speechProofs:[{...proof,approved:false}]}]) expect(speechPublished(kind,{...cfg,...change})).toBe(false);
  const offer={managed:true,provider:"service",language:"zh-CN",defaultVoice:"a",voices:[{id:"a"}],cost:2,quote:"first"};
  const selection=chooseSpeech({mode:"auto"},[offer],"历史");
  expect(speechReady(selection,{audioInspection:true},[{...offer,quote:"second"}])).toBe(false);
  expect(chooseSpeech({mode:"off"},[offer],"历史")).toEqual({mode:"off"});
});

it("V07: a partial speech stream without an end event must not be delivered",async()=>{
  const channel={apiKey:"fixture",model:"seed-tts-2.0",baseURL:"https://openspeech.bytedance.com",voiceOptions:{protocol:"volc",voices:[{id:"a",label:"A"}]}};
  const events=JSON.stringify({code:0,data:Buffer.from("ID3audio").toString("base64")});
  const request=body=>synthesizeSpeech(channel,{text:"旁白",voice:"a"},{fetcher:async()=>new Response(body)});
  await expect(request(events)).rejects.toMatchObject({code:"VOICE_RESULT_INVALID"});
  await expect(request(`${events}\n{"code":20000000}`)).resolves.toEqual(Buffer.from("ID3audio"));
});
