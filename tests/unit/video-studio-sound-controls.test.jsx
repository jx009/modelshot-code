// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {api} from '../../src/lib/client-api.js';
import {useAuditions,AuditionChoices} from '../../src/components/animation/AuditionChoices.jsx';
import MusicBrowser from '../../src/components/animation/MusicBrowser.jsx';
import PersonalVoices from '../../src/components/animation/PersonalVoices.jsx';
import * as recording from '../../src/components/animation/record-voice.js';
import LoopPicker from '../../src/components/animation/LoopPicker.jsx';
import ShelfAudio from '../../src/components/animation/ShelfAudio.jsx';
import ReviewTakes from '../../src/components/animation/ReviewTakes.jsx';
import {speechWarnings} from '../../src/lib/video/clip-sources.js';
import AnimationPreview from '../../src/components/animation/AnimationPreview.jsx';
import AnimationMixer from '../../src/components/animation/AnimationMixer.jsx';
import {soundtrack} from '../../src/lib/video/animation-media.js';
import {trackVolumes} from '../../src/lib/video/track-volume.js';
import {defaultBed,mixPlan} from '../../src/lib/video/audio-plan.js';
import VoiceLibrary from '../../src/app/[locale]/admin/voice-library/page.js';

vi.mock('../../src/lib/client-api.js',()=>({api:vi.fn(),requestKey:()=>"mock-admin-request-key"}));
vi.mock("next-intl",()=>({useLocale:()=>"zh"}));
vi.mock('../../src/components/ui/NavigationLink',()=>({default:"a"}));
beforeEach(()=>{
  vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();});

const saved={id:"cut",voiceVolume:.8,scoreVolume:.5,volume:.18,fxVolume:.6,bed:defaultBed,
  music:"song",originalMusic:true,hasScore:true,effects:true,captions:"off",
  scenes:[{index:1,shotId:"a",title:"Intro",duration:3,start:0,ready:true}]};
const rows=["speech","voice","score","music","effects"].map((kind,i)=>({
  kind,start:0,duration:3,volume:[.8,.4,.5,.18,.3][i],src:"mock-"+i,
}));
function stubSizing() {
  vi.stubGlobal("ResizeObserver",class {observe(){} disconnect(){}});
  vi.stubGlobal("matchMedia",()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
}
function preview(props={}) {
  stubSizing();
  return render(<AnimationPreview savedMix={saved} tracks={rows} scenes={saved.scenes} preview="" width={800} height={450}
    zh duration={3} autoPlay={false} {...props}/>);
}
const slider=(view,lane)=>view.container.querySelector(`.an-lane-title[data-kind="${lane}"] input[type=range]`);

const voicePage={
  enabled:true,channels:[{id:"db",name:"旁白通道",protocol:"volc3",selected:true,revision:"r1",ready:true,rollout:100,voices:[]}],
  cloning:{mode:"off",limit:1,revision:"clone-1",prepaid:0},
};
const voicePlans={revision:"p1",slotCredits:null,minuteCredits:10,referenceEnabled:false,perUser:3,configured:false};
it("saves both voice prices without changing system narration or displaying the saved key",async()=>{
  api.mockClear();
  api.mockResolvedValueOnce({...voicePage,plans:voicePlans}).mockResolvedValueOnce({ok:true})
    .mockResolvedValueOnce({...voicePage,plans:{...voicePlans,slotCredits:1250,minuteCredits:17,referenceEnabled:true,configured:true}});
  render(<VoiceLibrary/>);
  fireEvent.change(await screen.findByLabelText("复刻积分 / 个"),{target:{value:"1250"}});
  fireEvent.change(screen.getByLabelText("配音积分 / 分钟"),{target:{value:"17"}});
  fireEvent.click(screen.getByLabelText(/启用按分钟配音/));
  fireEvent.change(screen.getByLabelText("火山方舟 API Key"),{target:{value:"fixture-key"}});
  fireEvent.click(screen.getByText("保存个人音色设置"));
  await screen.findByText(/复刻设置已保存/);
  expect(api.mock.calls[1][1].body).toMatchObject({referenceEnabled:true,slotCredits:1250,minuteCredits:17,apiKey:"fixture-key"});
  expect(api.mock.calls[1][1].body).not.toHaveProperty("studioDefault");
  expect((await screen.findByLabelText("火山方舟 API Key")).value).toBe("");
  expect(screen.getByText("当前指定")).toBeTruthy();
});
it("discards the unsaved voice key on disabling reference narration",async()=>{
  api.mockClear();
  api.mockResolvedValueOnce({...voicePage,plans:voicePlans}).mockResolvedValueOnce({ok:true}).mockResolvedValueOnce(voicePage);
  render(<VoiceLibrary/>);
  const toggle=await screen.findByLabelText(/启用按分钟配音/);
  fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText("火山方舟 API Key"),{target:{value:"draft"}});
  fireEvent.click(toggle);
  fireEvent.click(screen.getByText("保存个人音色设置"));
  await screen.findByText(/复刻设置已保存/);
  expect(api.mock.calls[1][1].body).toMatchObject({referenceEnabled:false,apiKey:""});
});
it("requires admin consent for automatic allocation and saves without IDs, provider names or API keys",async()=>{
  api.mockClear();
  api.mockResolvedValueOnce(voicePage).mockResolvedValueOnce({ok:true})
    .mockResolvedValueOnce({...voicePage,cloning:{...voicePage.cloning,mode:"postpaid",total:3,free:3}});
  render(<VoiceLibrary/>);
  fireEvent.click(await screen.findByText("火山音色复刻"));
  fireEvent.change(screen.getByLabelText("分配方式"),{target:{value:"postpaid"}});
  const save=screen.getByText("保存复刻设置");
  expect(save.disabled).toBe(true);
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByRole("spinbutton"),{target:{value:"3"}});
  expect(save.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(save);
  await screen.findByText(/剩余 3 \/ 3/);
  expect(api.mock.calls[1]).toEqual(["/api/admin/voice-library",{method:"PATCH",key:"mock-admin-request-key",body:{
    id:"db",channelRevision:"r1",revision:"clone-1",mode:"postpaid",limit:3,confirmCharges:true,slots:[],reason:expect.any(String),
  }}]);
});

it("allows prepaid admins to paste dedicated IDs and rejects malformed input",async()=>{
  api.mockClear();
  api.mockResolvedValueOnce(voicePage).mockResolvedValueOnce({ok:true}).mockResolvedValueOnce(voicePage);
  render(<VoiceLibrary/>);
  fireEvent.click(await screen.findByText("火山音色复刻"));
  fireEvent.change(screen.getByLabelText("分配方式"),{target:{value:"prepaid"}});
  const save=screen.getByText("保存复刻设置"),box=screen.getByRole("textbox");
  fireEvent.change(box,{target:{value:"wrong"}});
  expect(save.disabled).toBe(true);
  fireEvent.change(box,{target:{value:"S_one，S_two\nS_one"}});
  fireEvent.click(save);
  await screen.findByText(/复刻设置已保存/);
  expect(api.mock.calls[1][1].body).toMatchObject({mode:"prepaid",slots:["S_one","S_two"],confirmCharges:false});
});

it("updates separate timeline levels in preview and resets one without clearing solo",()=>{
  const view=preview();
  const voice=slider(view,"voice"),music=slider(view,"music"),score=slider(view,"score");
  expect([voice.value,score.value,music.value,slider(view,"effects").value]).toEqual(["80","50","18","60"]);
  const solo=screen.getByLabelText("自选配乐 · 仅预览独听");
  fireEvent.click(solo);
  fireEvent.change(music,{target:{value:"33"}});
  fireEvent.change(voice,{target:{value:"0"}});
  expect([voice.value,score.value,music.value]).toEqual(["0","50","33"]);
  fireEvent.click(music.closest("details").querySelector("button"));
  expect([voice.value,music.value,solo.getAttribute("aria-pressed")]).toEqual(["0","18","true"]);
  expect(saved.volume).toBe(.18);
});

it("auditions a drag immediately, commits once on release and respects cancellation and track locks",()=>{
  const onLevel=vi.fn();
  const view=preview({onLevel,locks:["score"],draftMix:{volume:.27}});
  const music=slider(view,"music");
  expect(music.value).toBe("27");
  expect(slider(view,"score").disabled).toBe(true);
  expect(slider(view,"voice").min).toBe("1");
  music.setPointerCapture=vi.fn();
  const pointer=type=>fireEvent(music,Object.assign(new MouseEvent(type,{bubbles:true}),{isPrimary:true,pointerId:8}));
  pointer("pointerdown");
  fireEvent.change(music,{target:{value:"50"}});
  fireEvent.change(music,{target:{value:"62"}});
  expect(music.value).toBe("62");
  expect(onLevel).not.toHaveBeenCalled();
  pointer("pointercancel");
  expect(music.value).toBe("27");
  expect(onLevel).not.toHaveBeenCalled();
  pointer("pointerdown");
  fireEvent.change(music,{target:{value:"37"}});
  pointer("pointerup");
  pointer("lostpointercapture");
  expect(onLevel).toHaveBeenCalledTimes(1);
  expect(onLevel).toHaveBeenCalledWith("music",.37);
  fireEvent.change(slider(view,"effects"),{target:{value:"0"}});
  expect(onLevel).toHaveBeenLastCalledWith("effects",0);
});

it("keeps the saved recording gain intact and scales whole narration, clips, music and FX only once",()=>{
  const gains=[],ramp=vi.fn();
  vi.stubGlobal("AudioContext",class {
    state="running";
    currentTime=2;
    createMediaStreamDestination(){return {stream:{}};}
    createMediaElementSource(){return {connect:vi.fn()};}
    createGain(){
      const node={connect:vi.fn(),gain:{value:1,cancelScheduledValues:vi.fn(),setTargetAtTime(value,time,smoothing){
        this.value=value;ramp(value,time,smoothing);
      }}};
      gains.push(node);return node;
    }
  });
  vi.stubGlobal("Audio",class {});
  const bus=soundtrack(rows);
  const {ratios}=trackVolumes(saved,{voiceVolume:.4,scoreVolume:0,volume:.36,fxVolume:1});
  const audible=()=>rows.map((_,i)=>gains[i*2+1].gain.value*gains[i*2+2].gain.value);
  bus.listen([],null,ratios);
  expect(ramp).toHaveBeenCalledWith(.5,2,.006);
  expect(audible()).toEqual([.4,.2,0,.36,.5]);
  bus.listen(["voice"],null,ratios);
  expect(audible()).toEqual([0,0,0,.36,.5]);
  bus.listen([],"music",ratios);
  expect(audible()).toEqual([0,0,0,.36,0]);
  expect(rows.map((_,i)=>gains[i*2+1].gain.value)).toEqual(rows.map(row=>row.volume));
  expect(trackVolumes({volume:0},{volume:.5}).ratios.music).toBe(0);
});

it("edits the existing draft, supports undo and saves the same levels the renderer uses",()=>{
  stubSizing();
  const ref={current:null},save=vi.fn(),onState=vi.fn();
  const file={...saved,locks:["score"]};
  api.mockClear();
  render(<AnimationMixer {...{ref,file,save,onState}} active={false} width={800} height={450}
    index={0} usage={{}} targetLane={{lane:"music"}} playhead={()=>0} zh/>);
  act(()=>ref.current.setLevel("voice",.45));
  act(()=>ref.current.setLevel("music",.32));
  act(()=>ref.current.setLevel("score",.12));
  act(()=>ref.current.setLevel("voice",0));
  act(()=>ref.current.setLevel("effects",.26));
  fireEvent.click(screen.getByLabelText("撤销"));
  expect(onState.mock.calls.at(-1)[0].draft).toMatchObject({voiceVolume:.45,scoreVolume:.5,volume:.32,fxVolume:.6});
  fireEvent.click(screen.getByLabelText("重做"));
  act(()=>{ref.current.save();});
  const mix=save.mock.calls[0][0];
  expect(mix).toMatchObject({voiceVolume:.45,scoreVolume:.5,volume:.32,fxVolume:.26});
  const tracks=mixPlan({...mix,speechAsset:"talk"},[],[{sound:"pad",start:0,duration:1},{sound:"tick",start:0,duration:1}],3);
  expect(Object.fromEntries(tracks.map(track=>[track.kind,track.volume]))).toEqual({speech:.45,score:.5,music:.32,effects:.26});
  act(()=>ref.current.setLevel("music",saved.volume));
  expect(onState.mock.calls.at(-1)[0].draft).toMatchObject({voiceVolume:.45,volume:.18});
  act(()=>ref.current.setLevel("voice",saved.voiceVolume));
  act(()=>ref.current.setLevel("effects",saved.fxVolume));
  expect(onState.mock.calls.at(-1)[0]).toMatchObject({dirty:false,draft:null});
  fireEvent.click(screen.getByLabelText("撤销"));
  expect(onState.mock.calls.at(-1)[0].draft.fxVolume).toBe(.26);
  expect(api).not.toHaveBeenCalled();
});

it('keeps recommendations separate from applied music until the user applies one',()=>{
  const choose=vi.fn(),songs=[{id:"track",name:"Piano",duration:20,bpm:96}];
  render(<MusicBrowser expanded zh={false} songs={songs} context={{duration:15}} choose={choose}/>);
  expect(screen.queryByLabelText("In mix")).toBeNull();
  expect(choose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Use track"));
  expect(choose).toHaveBeenCalledWith("track",0,undefined);
});

it('does not present a record button before the voice service is enabled',async()=>{
  api.mockResolvedValueOnce({voices:[],reason:"disabled"});
  render(<PersonalVoices zh={false} library={[]} refresh={vi.fn()} onPick={vi.fn()}/>);
  fireEvent.click(screen.getByText("My voices"));
  await screen.findByText(/Voice cloning is not enabled/);
  expect(screen.queryByText("Record")).toBeNull();
});

const slot={credits:900,quote:"signed",cost:1},reference={rate:12,revision:"active-v2"};
async function recordedVoice(zh=true,settings={plans:{slot}}) {
  vi.stubGlobal("navigator",{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[]})}});
  vi.stubGlobal("OfflineAudioContext",vi.fn());
  vi.stubGlobal("MediaRecorder",class {
    start() {this.state="recording";}
    stop() {this.state="inactive";this.onstop();}
  });
  vi.stubGlobal("URL",class extends URL {
    static createObjectURL() {return "blob:local-recording";}
    static revokeObjectURL() {}
  });
  vi.spyOn(recording,"voiceWave").mockResolvedValue(new Blob(["mock recording"]));
  vi.spyOn(recording,"asBase64").mockResolvedValue("mock-audio");
  api.mockResolvedValueOnce({voices:[],...settings});
  render(<PersonalVoices zh={zh} library={[]} onPick={vi.fn()}/>);
  fireEvent.click(screen.getByText(zh?"我的音色":"My voices"));
  fireEvent.click(await screen.findByText(zh?"开始录音":"Record"));
  fireEvent.click(await screen.findByText(zh?/停止录音/:/Stop/));
  return screen.findByText(settings.plans.reference?"免费保存录音":zh?"保存音色":"Save voice");
}

it("names the platform in consent and discloses the configured processor before saving",async()=>{
  const save=await recordedVoice(true,{plans:{reference,slot}});
  const consent=screen.getByRole("checkbox",{name:/同意来塔绘梦加密保存录音.*仅供我的账号使用/});
  expect(consent.labels[0].textContent).not.toMatch(/阿里云|火山引擎/);
  const summary=screen.getByText("录音处理说明");
  expect(summary.closest("details").open).toBe(false);
  fireEvent.click(summary);
  expect(summary.closest("details").open).toBe(true);
  expect(screen.getByText(/将录音和文稿发送给火山引擎/)).toBeTruthy();
  expect(consent.checked).toBe(false);
  fireEvent.change(screen.getByRole("textbox"),{target:{value:"我的配音"}});
  fireEvent.click(consent);
  api.mockResolvedValueOnce({voices:[],reason:"personalLimit"});
  await act(async()=>{fireEvent.click(save);});
  expect(api.mock.calls.at(-1)[1].body).toMatchObject({action:"enroll",consent:"reference-v1",credits:0,revision:"active-v2",label:"我的配音"});
  expect(screen.getByText(/按分钟配音的录音已存满.*可以免费保存新录音/)).toBeTruthy();
});

it("refreshes the picker after a partial cloud removal and lets the owner retry",async()=>{
  const entry={id:"pv:abc",label:"测试讲解",state:"ready",cloudRemoval:true};
  const refresh=vi.fn();
  api.mockResolvedValueOnce({voices:[entry],reason:"personalLimit"}).mockRejectedValueOnce({code:"PERSONAL_VOICE_PROVIDER"})
    .mockResolvedValueOnce({voices:[{...entry,state:"deleting"}],reason:"personalLimit"});
  render(<PersonalVoices zh library={[{provider:"provider",voices:[{...entry,personal:true}]}]} refresh={refresh}/>);
  fireEvent.click(screen.getByText("我的音色"));
  fireEvent.click(await screen.findByLabelText("移除 测试讲解"));
  expect(screen.getByText(/永久删除云端音色和来塔绘梦保存的试听样音/)).toBeTruthy();
  fireEvent.click(screen.getByText("确认移除"));
  await screen.findByText(/云端删除未完成/);
  expect(screen.queryByText("选择")).toBeNull();
  expect(refresh).toHaveBeenCalled();
  expect(screen.getByLabelText("移除 测试讲解").disabled).toBe(false);
});

it("voice save validation shows each missing field, focuses the first and submits only after correction",async()=>{
  const save=await recordedVoice();
  const name=screen.getByRole("textbox"),consent=screen.getByRole("checkbox",{name:/同意来塔绘梦复刻音色.*仅供我的账号使用/});
  expect(consent.labels[0].textContent).not.toMatch(/阿里云|火山引擎|保存试听样音/);
  fireEvent.click(screen.getByText("录音处理说明"));
  expect(screen.getByText(/火山引擎/)).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(save);
  expect(screen.getAllByRole("alert")).toHaveLength(2);
  expect(document.activeElement).toBe(name);
  expect(name.getAttribute("aria-describedby")).toBe(screen.getByText("请填写音色名称。").id);
  fireEvent.click(consent);
  fireEvent.change(name,{target:{value:"   "}});
  fireEvent.click(save);
  expect(screen.getByRole("alert").textContent).toContain("请填写音色名称");
  fireEvent.change(name,{target:{value:"讲解\u200b声"}});
  expect(screen.getByRole("alert").textContent).toContain("不支持的字符");
  fireEvent.change(name,{target:{value:"  我的讲解声  "}});
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(consent);
  fireEvent.click(save);
  expect(document.activeElement).toBe(consent);
  expect(consent.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id);
  expect(screen.getByRole("alert").textContent).toContain("请勾选");
  expect(recording.asBase64).not.toHaveBeenCalled();
  expect(api).toHaveBeenCalledTimes(1);
  fireEvent.click(consent);
  expect(screen.queryByRole("alert")).toBeNull();
  api.mockResolvedValueOnce({voices:[]});
  await act(async()=>{fireEvent.click(save);});
  expect(api).toHaveBeenCalledTimes(1);
  await act(async()=>{fireEvent.click(screen.getByText("确认扣除 900 积分"));});
  expect(api).toHaveBeenCalledTimes(2);
  expect(api.mock.calls[1][1].body).toMatchObject({action:"enroll",label:"我的讲解声",credits:900,revision:"signed",consent:"slot-v1",audio:"mock-audio"});
});

it("switching voice plans keeps the recording and requires renewed consent before a purchase",async()=>{
  await recordedVoice(true,{plans:{slot,reference}});
  fireEvent.change(screen.getByRole("textbox"),{target:{value:"示例"}});
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("专属音色"));
  expect(screen.getByRole("checkbox").checked).toBe(false);
  expect(screen.getByRole("textbox").value).toBe("示例");
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("保存音色"));
  expect(screen.getByText("确认扣除 900 积分")).toBeTruthy();
  fireEvent.click(screen.getByText("按分钟配音"));
  expect(screen.queryByText("确认扣除 900 积分")).toBeNull();
  expect(screen.getByRole("checkbox").checked).toBe(false);
  expect(api).toHaveBeenCalledTimes(1);
});
it("voice save validation resets errors and consent on retake",async()=>{
  const save=await recordedVoice(false);
  fireEvent.click(screen.getByRole("checkbox",{name:/authorize LetaiDraw/}));
  fireEvent.click(save);
  expect(screen.getByRole("alert").textContent).toBe("Enter a voice name.");
  fireEvent.click(screen.getByText("Retake"));
  fireEvent.click(await screen.findByText(/Stop/));
  await screen.findByText("Save voice");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("checkbox").checked).toBe(false);
  expect(api).toHaveBeenCalledTimes(1);
});

const run={id:'r',steps:2,revision:100};
const targets=[{shotId:'s',duration:3,narration:'A sentence.'}];
function Review({quote='a'}) {
  const lookup=useAuditions({sessionId:'session',run,targets,enabled:true,voice:{mode:'library',id:'test',quote,cost:5}});
  return <><AuditionChoices {...lookup} zh={false}/><button type="button" onClick={lookup.refreshMatches}>Recheck</button>
    <button type="button" disabled={lookup.checking}>Confirm {lookup.amount}</button></>;
}
const tick=()=>act(async()=>{await vi.advanceTimersByTimeAsync(260);});
const response=id=>({items:[{id,shotId:'s',audioMs:2800}]});

it('requires explicit reuse and discards consent if refreshing yields a different recording',async()=>{
  vi.useFakeTimers();api.mockResolvedValueOnce(response('one')).mockResolvedValueOnce(response('two'));
  render(<Review/>);
  expect(screen.getByText('Confirm 5').disabled).toBe(true);
  await tick();
  const choice=screen.getByRole('checkbox');expect(choice.checked).toBe(false);
  fireEvent.click(choice);expect(screen.getByText('Confirm 0').disabled).toBe(false);
  fireEvent.click(screen.getByText('Recheck'));await tick();
  expect(screen.getByRole('checkbox').checked).toBe(false);
  expect(screen.getByText('Confirm 5').disabled).toBe(false);
  expect(api.mock.calls.every(([url])=>url.endsWith('action=auditionMatches'))).toBe(true);
});
it('discards late sample lookup responses after a voice offer changes',async()=>{
  vi.useFakeTimers();let release;
  api.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;})).mockResolvedValueOnce({items:[]});
  const view=render(<Review/>);await tick();view.rerender(<Review quote="b"/>);await tick();
  await act(async()=>{release(response('expired'));});
  expect(screen.queryByRole('checkbox')).toBeNull();expect(screen.getByText('Confirm 5').disabled).toBe(false);
});
it('keeps invalid music loops local and requires apply before committing a window',()=>{
  const apply=vi.fn();render(<LoopPicker duration={8} zh={false} src="/audio" apply={apply}/>);
  fireEvent.click(screen.getByText(/Loop excerpt/,{selector:"summary"}));
  const end=screen.getByLabelText('Source out');
  fireEvent.change(end,{target:{value:'0.4'}});
  expect(screen.getByText('Use excerpt').disabled).toBe(true);
  fireEvent.change(end,{target:{value:'1.5'}});expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Use excerpt'));expect(apply).toHaveBeenCalledWith({from:0,to:1.5});
});
it('seeks an inspected waveform without automatically playing or re-uploading',()=>{
  const play=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue(undefined);
  render(<ShelfAudio item={{id:'owned',title:'Test',duration:2,peaks:Array(96).fill(20)}} zh={false}/>);
  fireEvent.change(screen.getByRole('slider'),{target:{value:'1.25'}});
  expect(screen.getByLabelText('Test',{selector:"audio"}).currentTime).toBe(1.25);
  expect(play).not.toHaveBeenCalled();
});
it('does not allow skipping to the end to confirm uploaded narration',()=>{
  const file={speechAsset:'take',speechReview:true,speechDuration:2,scenes:[{duration:2,narration:'Test.'}]};
  const confirm=vi.fn();
  render(<ReviewTakes reviews={speechWarnings(file,{})} file={file} zh={false} confirm={confirm} replace={vi.fn()}/>);
  fireEvent.change(screen.getByRole('slider'),{target:{value:'2'}});
  const accept=screen.getByText('Confirm complete take');expect(accept.disabled).toBe(true);
  fireEvent.click(accept);expect(confirm).not.toHaveBeenCalled();
  expect(screen.queryByText('Replace this take')).toBeNull();
});
