// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import AnimationStyles from "../../src/components/animation/AnimationStyles.jsx";
import HeroWall,{templateColumns} from "../../src/components/discover/HeroWall.jsx";
import AnimationLauncher from "../../src/components/video/AnimationLauncher.jsx";
import VideoTemplates,{TemplateDialog} from "../../src/components/video/VideoTemplates.jsx";
import {VideoDraftProvider,useVideoDrafts} from "../../src/components/video/VideoDrafts.jsx";
import {api} from "@/lib/client-api";
import {animationBrief} from "../../src/components/video/animation-creation.js";
import {animationStyles,channelPresets,channelStyles,MAX_ANIMATION_STYLES} from "../../src/lib/video/animation-styles.js";
import {AnimationSettingsFields} from "../../src/app/[locale]/admin/providers/_AnimationChannelFields.jsx";
import {styleArtwork} from "../../src/lib/video/style-art.js";
import {styleGroups,styleRules} from "../../src/lib/video/style-catalog.js";
import {filmTemplates,recipeDraft} from "../../src/lib/video/film-templates.js";
import {filmSpec,editorPlan} from "../../src/lib/video/film-spec.js";
import {chooseStyle,styleRequest,restylePlan,styleInstruction} from "../../src/lib/domain/studio/style-direction.js";
import {applyToolCalls,MANIFEST,scenePath,timeline} from "../../src/lib/domain/studio/animation-project.js";
import {playbackFiles,reuseDrawings} from "../../src/lib/domain/studio/animation-cast.js";
import {sceneDocument} from "../../src/lib/domain/studio/animation-templates.js";
import {mergeFinished,splitFinished} from "../../src/lib/video/film-splice.js";
import {checkScene} from "../../src/lib/domain/studio/animation-checks.js";

vi.mock("@/components/ui/Modal",()=>({default:({children})=><div role="dialog">{children}</div>}));
vi.mock("next/image",()=>({default:({src})=><span data-image={src}/>}));
vi.mock("@/lib/client-api",()=>({api:vi.fn(),requestKey:()=>"key"}));
vi.mock("@/lib/studio/project-list",()=>({invalidateProjectLists:vi.fn()}));
vi.mock("@/components/auth/AuthProvider",()=>({useAuth:()=>({})}));
vi.mock("@/hooks/useNavigationRouter",()=>({useNavigationRouter:()=>({})}));
vi.mock("@/components/video/LauncherVoices",()=>({default:()=>null}));
vi.mock("@/components/video/VideoModes",()=>({default:()=>null}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});

const preview='<svg viewBox="0 0 160 90"><use href="#cast-kit-base" width="160" height="90"/><g id="mark"><use href="#cast-kit-actor" width="160" height="90"/></g></svg>';
const drawing='<svg viewBox="0 0 160 90"><defs><symbol id="cast-moon" viewBox="0 0 30 30"><circle cx="15" cy="15" r="13"/></symbol></defs><g id="mark"><use href="#cast-moon" width="30" height="30"/></g></svg>';
const tracks=[{target:"#mark",start:0,duration:1,from:{x:0},to:{x:5}}];
const run=(name,args,files=new Map(),style="auto:lesson")=>applyToolCalls({
  kind:"html",promptRatio:"9:16",promptDuration:4,direction:{continuous:true,templateRequest:styleRequest(style)}
},{tool_calls:[{id:"1",function:{name,arguments:JSON.stringify(args)}}]},files,false);
const propose=()=>run("confirm_script",{
  title:"尺规",summary:"画两个圆",style:"ignore",templateId:"ruler",
  visualDirection:{colors:{background:"#ffffff"}},
  scenes:[1,2].map(n=>({title:"第"+n+"步",durationSec:2,scriptText:"圆。",visualSummary:"画弧"}))
}).question.plan;

describe("versioned style templates",()=>{
  it("keeps all preview symbols out of new films while allowing original cast members",()=>{
    expect(styleGroups).toHaveLength(9);
    expect(animationStyles).toHaveLength(54);
    const pictures=new Set(),checks=new Set(),ids=new Set();
    for (const item of animationStyles) {
      const template=chooseStyle(styleRequest(item.id),"foreign");
      expect(template).toMatchObject({id:item.id,version:1,palette:{paper:item.paper,ink:item.ink,accent:item.accent}});
      const {base,actor}=styleArtwork(item.id,item);
      expect(base.length*actor.length).toBeGreaterThan(0);
      expect(()=>reuseDrawings(new Map(),preview,false,{template})).toThrow(/Preview/);
      expect(styleInstruction(template,"16:9",true)).not.toContain("cast-kit");
      const html=reuseDrawings(new Map(),drawing,false,{template});
      expect(html).toBe(drawing);
      checkScene({html,css:"",tracks},2);
      expect(styleInstruction(template,"9:16",true)).toContain(template.portrait);
      expect(styleInstruction(template,"16:9")).toContain(template.anchor);
      pictures.add(base+actor);checks.add(template.check);ids.add(item.id);
    }
    for (const set of [pictures,checks,ids]) expect(set.size).toBe(54);
    expect(styleArtwork("nodes",{...animationStyles[0],accent:'"><script>'})).toBeNull();
  });

  it("upgrades old defaults while respecting channel edits and the admin save format",()=>{
    const defaults=channelStyles();
    expect(defaults).toHaveLength(54);
    expect(defaults.length).toBeLessThan(MAX_ANIMATION_STYLES);
    for (const entry of defaults) {
      expect(Object.keys(entry).sort()).toEqual(["accent","brief","en","id","ink","paper","title","zh"]);
      expect(entry.title.length).toBeLessThanOrEqual(16);
      expect(entry.brief.length).toBeLessThanOrEqual(500);
      expect(entry.id).toMatch(/^[a-z0-9_-]{1,64}$/);
    }
    const legacy=channelPresets.filter(s=>styleRules.some(rule=>!rule.swatch && rule.id===s.id));
    expect(legacy).toHaveLength(18);
    expect(channelStyles(legacy)).toEqual(defaults);
    const edited=legacy.map((s,i)=>i?s:{...s,paper:"#101010"});
    expect(channelStyles(edited)).toEqual(edited);
    expect(channelStyles([])).toEqual([]);
    const change=vi.fn();
    render(<AnimationSettingsFields value={{animationStyles:edited}} onChange={change}/>);
    fireEvent.click(screen.getByRole("button",{name:/补齐 36 套预设/,hidden:true}));
    const saved=change.mock.calls[0][0].animationStyles;
    expect(saved).toHaveLength(54);
    expect(saved[0].paper).toBe("#101010");
    expect(styleRequest(saved[0].id,saved).template.palette.paper).toBe("#101010");
    const custom={...saved[0],id:"custom-channel"};
    expect(chooseStyle(styleRequest(custom.id,[custom]))).toMatchObject({id:custom.id,palette:{paper:"#101010"}});
    expect(animationBrief("html",{style:null,prompt:"画圆",duration:4},null,[],true).style).toBe("");
    expect(animationBrief("html",{style:"auto:lesson",prompt:"画圆",duration:4},{styles:[custom]},[],true).style).toBe("");
  });

  it("keeps group Auto inside the selected list without requiring another call",()=>{
    expect(chooseStyle(styleRequest(""),"custom")).toBeNull();
    expect(chooseStyle(styleRequest(""),"cursor").id).toBe("cursor");
    expect(chooseStyle(styleRequest("auto:lesson"),"nodes").group).toBe("lesson");
    expect(chooseStyle(styleRequest("auto:lesson"),undefined).group).toBe("lesson");
    expect(styleRequest("auto:missing")).toBeNull();
    expect(styleRequest("auto:lesson",animationStyles.filter(s=>s.group==="data"))).toBeNull();
    expect(styleRequest("film:song:65534")).toBeNull();
  });

  it("reuses a film edition without copying the subject, dialogue, audio or timing",()=>{
    for (const item of filmTemplates) {
      const patch=recipeDraft(item,true,true);
      expect(Object.keys(patch).sort()).toEqual(["direction","style"]);
      expect(patch.style.length).toBeLessThanOrEqual(64);
      const picked=styleRequest(patch.style);
      expect(picked,item.id).toMatchObject({mode:"fixed",template:{source:{id:item.id,version:item.version}}});
      expect(picked.template.brief).toBe(patch.direction);
      expect(picked.template).not.toHaveProperty("scenes");
      expect(picked.template).not.toHaveProperty("duration");
    }
    const patch=recipeDraft(filmTemplates.find(f=>f.id==="song"),true,true);
    const brief=animationBrief("html",{...patch,prompt:"怎么画圆",ratio:"9:16",duration:35},null,[],true);
    expect(brief).toMatchObject({direction:"",style:patch.style,prompt:"怎么画圆"});
    expect(JSON.stringify(styleRequest(brief.style))).not.toMatch(/1050|北宋|西夏|同一年/);
    expect(animationBrief("svg",{...patch,prompt:"loop",duration:8},null,[],true).direction).toBe(patch.direction);
  });

  it("roundtrips a fixed design and compiles shared and standalone drawings on the same clock",()=>{
    const plan=propose();
    const spec=filmSpec(plan);
    expect(spec.styleTemplate).toMatchObject({id:"ruler",version:1});
    expect(spec.visualDirection.colors.background).toBe(spec.styleTemplate.palette.paper);
    expect(filmSpec(editorPlan(spec))).toEqual(spec);
    expect(filmSpec(plan,{portable:true}).styleTemplate).toEqual(spec.styleTemplate);
    const files=new Map([[MANIFEST,JSON.stringify(spec)]]);
    expect(run("write_scene",{index:1,html:preview,css:"",tracks},files).changes.size).toBe(0);
    expect(run("write_film",{html:preview,chapters:[{index:1}]},files).changes.size).toBe(0);
    const shot=run("write_scene",{index:1,html:drawing,css:"",tracks},files);
    expect(shot.changes.get(scenePath(1)),shot.problem).toContain("<symbol");
    const batch=run("write_film",{html:drawing,css:"",chapters:[1,2].map(index=>({index,moves:[{target:"#mark",start:0,duration:1,to:{x:index*6}}]}))},files);
    expect(batch.changes.get(scenePath(1)),batch.problem).toContain("<symbol");
    expect(JSON.parse(batch.changes.get(scenePath(2))).tracks[0].from.x).toBe(6);
  });

  it("keeps partial visual overrides local, then clears them on a full restyle",()=>{
    const plan=propose();
    plan.scenes[0].voiceId="take";
    const change=styleRequest("nodes").template;
    const local=editorPlan(filmSpec(restylePlan(plan,[1],change)));
    expect(local.styleTemplate.id).toBe("ruler");
    expect(local.scenes[0].styleTemplate).toEqual(change);
    expect(local.scenes[1].styleTemplate).toBeUndefined();
    expect(restylePlan(local,[1],null,"蓝色铅笔线").scenes[0].styleTemplate.brief).toBe("蓝色铅笔线");
    const all=restylePlan(local,[1,2],styleRequest("chalk").template);
    expect(all.styleTemplate.id).toBe("chalk");
    expect(all.scenes[0].styleTemplate).toBeUndefined();
    expect(all.scenes[0]).toMatchObject({voiceId:"take",narration:"圆。",duration:2});
    expect(restylePlan(all,[1,2],null,"铅笔手绘").styleTemplate).toBeUndefined();
  });

  it("keeps the original paper and backdrop on both sides of a changed shot, even through a splice",()=>{
    const plan=propose();
    plan.scenes.push({...plan.scenes[1],shotId:"s3"});
    const change=styleRequest("nodes").template;
    const local=restylePlan(plan,[2],change);
    expect(filmSpec(local,{portable:true}).scenes[1].styleTemplate).toEqual(change);
    const root='<svg viewBox="0 0 160 90">';
    const stage=color=>'<defs><symbol id="cast-stage" viewBox="0 0 160 90"><rect width="160" height="90" fill="'+color+'"/></symbol></defs><use href="#cast-stage" width="100%" height="100%"/>';
    const part=backdrop=>({html:root+backdrop+'<circle id="mark" cx="20" cy="40" r="6"/></svg>',css:"",tracks});
    const files=new Map([[MANIFEST,JSON.stringify(filmSpec(local))],
      [scenePath(1),JSON.stringify(part(stage("#ababab")))],
      [scenePath(2),JSON.stringify(part(""))],
      [scenePath(3),JSON.stringify(part(""))]]);
    const shots=timeline(files);
    expect(playbackFiles(files,shots).get(scenePath(2))).not.toContain("#ababab");
    files.set(scenePath(2),JSON.stringify(part(stage("#ff0000"))));
    const playback=playbackFiles(files,shots);
    expect(playback.get(scenePath(3))).toContain("#ababab");
    expect(playback.get(scenePath(3))).not.toContain("#ff0000");
    const renderData=rows=>{
      const html=sceneDocument(rows,1280,720,6);
      expect(html).not.toContain(change.anchor);
      expect(html).not.toContain("styleTemplate");
      return JSON.parse(html.split("const data=")[1].split(",total=")[0]);
    };
    const parts=shots.map(scene=>({...scene,...JSON.parse(playback.get(scenePath(scene.index)))}));
    expect(renderData(parts).map(s=>s.localPaper)).toEqual([undefined,change.palette.paper,undefined]);
    expect(renderData([parts[1]])[0].localPaper).toBe(change.palette.paper);
    expect(renderData([{...parts[1],styleTemplate:{palette:{paper:"red!important"}}}])[0].localPaper).toBeUndefined();
    const merged=mergeFinished({scene:shots[1],part:part("")},{scene:shots[2],part:part("")},1280);
    expect(renderData([{...merged.scene,...merged.part}]).map(s=>s.localPaper)).toEqual([change.palette.paper,undefined]);
    const revised=restylePlan({...local,scenes:[merged.scene]},[1],styleRequest("chalk").template);
    expect(revised.scenes[0].panels.every(panel=>!Object.hasOwn(panel,"styleTemplate"))).toBe(true);
    const [,after]=splitFinished(merged.scene,merged.part,2,"other",1280);
    expect(after.scene.styleTemplate).toBeUndefined();
  });

  it("browses and previews without selecting or submitting",()=>{
    const pick=vi.fn();
    render(<AnimationStyles gallery allowGroup zh value="nodes" onChange={pick}/>);
    fireEvent.click(screen.getByRole("button",{name:"地图旅行"}));
    expect(pick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"星夜航迹"}));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"暂停"}));
    expect(screen.getByRole("dialog").querySelector(".lt-study").dataset.playing).toBe("false");
    fireEvent.click(screen.getByRole("button",{name:"播放"}));
    expect(pick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"用这个风格"}));
    expect(pick).toHaveBeenCalledWith("night-map");
    fireEvent.click(screen.getByRole("button",{name:"AI 在「地图旅行」中挑选"}));
    expect(pick).toHaveBeenLastCalledWith("auto:map");
  });

  it("offers the entire catalog as a continuous grid and searches the actual sample topics",()=>{
    const {container}=render(<AnimationStyles gallery zh onChange={vi.fn()}/>);
    expect(screen.getByRole("heading",{name:/视频模板/})).toBeTruthy();
    const cards=container.querySelectorAll("[data-preset]");
    expect(cards).toHaveLength(animationStyles.length);
    expect(new Set(Array.from(cards,c=>c.dataset.preset)).size).toBe(animationStyles.length);
    expect(screen.queryByText(/查看全部 .* 套/)).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"),{target:{value:"从秦到东汉"}});
    expect(container.querySelector("[data-preset]").dataset.preset).toBe("dynasty");
    expect(container.querySelectorAll("[data-preset]")).toHaveLength(1);
    expect(api).not.toHaveBeenCalled();
  });

  it("uses the current channel's template frames on the video wall and restores the photo wall",()=>{
    const styles=channelPresets.filter(s=>["night-map","comic","chalk"].includes(s.id));
    const tiles=templateColumns(channelPresets).flat();
    expect(new Set(tiles.map(tile=>tile.item.id)).size).toBe(32);
    expect(templateColumns([])).toEqual([]);
    vi.stubGlobal("matchMedia",()=>({matches:true}));
    const {container,rerender}=render(<HeroWall video styles={styles}/>);
    expect(container.querySelector("iframe, [data-image]")).toBeNull();
    const wall=container.querySelector(".lh-wall[data-templates]");
    const art=[...wall.querySelectorAll("[data-style]")];
    expect(new Set(art.map(el=>el.dataset.style))).toEqual(new Set(styles.map(s=>s.id)));
    expect(art.every(el=>el.querySelector(".lt-projection").shadowRoot.querySelector("svg"))).toBe(true);
    expect(new Set(art.map(el=>el.style.aspectRatio)).size).toBeGreaterThan(1);
    rerender(<HeroWall video styles={styles.slice(0,1)} paused/>);
    expect(wall.dataset.paused).toBe("true");
    expect(wall.querySelector('[data-style]:not([data-style="'+styles[0].id+'"])')).toBeNull();
    rerender(<HeroWall video={false}/>);
    expect(container.querySelectorAll("[data-image]").length).toBeGreaterThan(0);
    expect(container.querySelector("[data-style]")).toBeNull();
    expect(api).not.toHaveBeenCalled();
  });

  it.each(["html","svg"])("applies the same %s template in place without replacing the script or launching",async kind=>{
    const prior={prompt:"保留这句话",ratio:"9:16",duration:42,direction:"旧的方向",
      audio:{voice:{id:"speaker"}},manuscript:{mode:"exact",text:"完整原稿"}};
    let current;
    const composer={current:document.createElement("div")};
    composer.current.innerHTML='<div class="ms-source"><textarea></textarea></div>';
    composer.current.scrollIntoView=vi.fn();
    document.body.append(composer.current);
    function Draft() {
      const drafts=useVideoDrafts();
      current=drafts.draft(kind);
      return <><button onClick={()=>drafts.edit(kind,prior)}>填入</button>
        <VideoTemplates kind={kind} zh composer={composer} styles={channelPresets.filter(s=>s.id==="chalk")}/></>;
    }
    try {
      render(<VideoDraftProvider userId="reader"><Draft/></VideoDraftProvider>);
      fireEvent.click(screen.getByText("填入"));
      fireEvent.click(screen.getByRole("button",{name:"黑板推演"}));
      expect(current).toMatchObject(prior);
      fireEvent.click(screen.getByRole("button",{name:"用这个风格"}));
      expect(current).toMatchObject({...prior,direction:"",style:"chalk"});
      await waitFor(()=>expect(composer.current.scrollIntoView).toHaveBeenCalledWith({block:"center"}));
      expect(document.activeElement).toBe(composer.current.querySelector("textarea"));
      expect(api).not.toHaveBeenCalled();
    } finally {composer.current.remove();}
  });

  it.each(["html","svg"])("highlights only the existing %s style control after confirmation and clears it on Auto",async kind=>{
    const composer={current:null};
    const touch=kind==="svg";
    vi.stubGlobal("matchMedia",query=>({matches:touch && ["(pointer: coarse)","(prefers-reduced-motion: reduce)"].includes(query)}));
    const styles=channelPresets.filter(s=>s.id==="formula");
    render(<VideoDraftProvider>
      <div ref={composer}><AnimationLauncher zh mode={kind} modes={[kind]} visible/></div>
      <VideoTemplates zh kind={kind} styles={styles} composer={composer}/>
    </VideoDraftProvider>);
    composer.current.scrollIntoView=vi.fn();
    const control=screen.getByRole("button",{name:"视觉风格"});
    control.animate=vi.fn();
    const prompt=screen.getByLabelText("视频创意");
    const buttons=composer.current.querySelectorAll("button").length;
    fireEvent.click(screen.getByRole("button",{name:"移项推导"}));
    expect(control.hasAttribute("data-highlighted")).toBe(false);
    fireEvent.click(screen.getByRole("button",{name:"用这个风格"}));
    await waitFor(()=>expect(composer.current.scrollIntoView).toHaveBeenCalled());
    expect(document.activeElement).toBe(touch?control:prompt);
    expect(control.animate).toHaveBeenCalledTimes(touch?0:1);
    expect(control.textContent).toBe("移项推导");
    expect(control.dataset.highlighted).toBe("true");
    expect(composer.current.querySelectorAll("button")).toHaveLength(buttons);
    fireEvent.change(prompt,{target:{value:"讲解一元一次方程"}});
    expect(control.dataset.highlighted).toBe("true");
    fireEvent.click(screen.getByRole("button",{name:"AI 自动选"}));
    expect(control.hasAttribute("data-highlighted")).toBe(false);
    expect(prompt.value).toBe("讲解一元一次方程");
    expect(api).not.toHaveBeenCalled();
  });

  it("uses the same catalog alone for finished-video revisions and respects removed styles",()=>{
    const change=vi.fn();
    render(<TemplateDialog revision kind="html" styles={channelPresets.filter(s=>s.id==="atlas")} zh onChange={change} onClose={vi.fn()}/>);
    expect(screen.queryByText("成片案例")).toBeNull();
    expect(screen.queryByRole("button",{name:"黑板推演"})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"青绿舆图"}));
    fireEvent.click(screen.getByRole("button",{name:"用这个风格"}));
    expect(change).toHaveBeenCalledWith("atlas");
    expect(api).not.toHaveBeenCalled();
  });

  it("keeps existing selections on search and allows returning to global Auto",()=>{
    const pick=vi.fn();
    render(<AnimationStyles compact allowGroup zh value="auto:lesson" onChange={pick}/>);
    expect(screen.getAllByRole("radio")).toHaveLength(6);
    fireEvent.change(screen.getByRole("searchbox"),{target:{value:"尺规"}});
    fireEvent.click(screen.getByRole("radio",{name:"尺规作图"}));
    expect(pick).toHaveBeenCalledWith("ruler");
    fireEvent.click(screen.getByRole("button",{name:"AI 自动选"}));
    expect(pick).toHaveBeenLastCalledWith("");
  });
});
