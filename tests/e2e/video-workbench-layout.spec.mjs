import {test,expect} from "@playwright/test";
import {previewDocument,sceneDocument} from "../../src/lib/domain/studio/animation-templates.js";

// Render the real client route without a model, account media or paid writes.
// Keep the project deliberately small so changes in controls are easy to see.
const id="studio-layout-fixture";
const scene={index:1,shotId:"shot-1",ready:true,start:0,duration:6,title:"一枚简放不下的年代",
  narration:"公元二百三十年，谁在统治中国？",transition:"cut",description:"竹简上的年代",layers:[],fx:[]};
const source={html:'<div id="date">230</div>',css:"",tracks:[]};
const preview=previewDocument("html",sceneDocument([{...scene,...source}],1280,720,6,"outline"),false,"",6);
const file={id:"layout-file",mode:"scenes",title:"历史长卷",scenes:[scene],preview,content:preview,
  sources:{"scenes/1.json":JSON.stringify(source)},effects:true,originalMusic:false,volume:.18,captions:"outline",score:[],locks:[]};
const model={id:"director",label:"动画导演 · Long director name for Chinese and English projects (SVG / HTML)",
  pricing:{inputTokensPer1M:1,cachedInputTokensPer1M:1,outputTokensPer1M:2},styles:[],frameVision:true};
const snapshot={session:{id,name:file.title,kind:"html",ratio:"16:9",width:1280,height:720,duration:6,messages:[
  {id:"brief",role:"user",text:"讲讲中国历史"},
  {id:"plan",role:"assistant",kind:"script",plan:{title:file.title,scenes:[scene],captions:"outline"},estimate:[10,30]},
  {id:"made",role:"assistant",shots:[1],tools:["native_voice","native_voice"]},
]},run:{id:"layout-run",status:"completed",version:1,revision:1,steps:2,channel:model.id,
  usage:{credits:123456,pendingCost:0,operation:"shot",sources:[],pendingVisuals:[]}},fileId:file.id,versions:[],shared:[]};

for(const locale of ["zh","en"]) test(`studio prompt, history and audio/caption inspector (${locale})`,async({page,isMobile},info)=>{
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.route("**/api/animation/**",route=>{
    const req=route.request(),url=new URL(req.url());
    if(req.method()!=="GET"){errors.push(req.method());return route.abort();}
    const json=url.pathname.endsWith("/files")?file:url.pathname.endsWith("/media")?{assets:[],voices:[],imageCost:null}:
      url.pathname.endsWith("/export")?{jobs:[]}:url.searchParams.has("catalog")?{models:[model],voices:[]}:snapshot;
    return route.fulfill({json});
  });
  await page.route("**/api/video/music*",route=>route.fulfill({json:{tracks:[]}}));
  const zh=locale==="zh",width=isMobile?320:1440;
  await page.setViewportSize({width,height:isMobile?844:900});
  await page.goto(`/${locale}/animation/${id}`);
  await page.evaluate(theme=>document.documentElement.dataset.theme=theme,zh?"dark":"light");
  const studio=page.locator(".an-work"),prompt=studio.locator(".vs-prompt"),pane=studio.locator(".vs-inspector");
  const open=tool=>studio.locator(`[data-tool="${tool}"]`).click();
  const capture=async(name,element)=>{
    const overflow=await element.evaluate(node=>[node,...node.querySelectorAll(".vs-compose-actions,.vt-mixer-fields,.vt-times,.vt-actions,.va-transport,.vt-songs,.vt-search,.vs-apply-mix")]
      .filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.className));
    expect(overflow).toEqual([]);
    await info.attach(`${name}-${locale}-${width}`,{body:await element.screenshot(),contentType:"image/png"});
  };
  await expect(studio.locator('[data-tool="captions"]')).toBeVisible();
  const outline=studio.locator(".vs-outline-card");
  await outline.locator("summary").click();
  await expect(outline.locator("li time")).toHaveText("6s");
  await capture("outline",outline);
  await studio.locator(".an-process-history summary").click();
  await expect(studio.locator(".an-process-history li small")).toHaveText(zh?"2 次":"2×");
  const copy=prompt.locator("textarea"),submit=prompt.locator('[type="submit"]');
  await expect(submit).toBeDisabled();
  await copy.fill("调整右侧的年份");
  await copy.press("Shift+Enter");
  await expect(copy).toHaveValue("调整右侧的年份\n");
  await expect(submit).toBeEnabled();
  await capture("prompt",prompt);
  await prompt.locator(".an-fly").first().locator("summary").click();
  await expect(prompt.locator(".an-fly[open] .an-pop")).toContainText(model.label);
  await page.keyboard.press("Escape");
  await expect(prompt.locator(".an-fly[open]")).toHaveCount(0);
  await open("music");
  const search=pane.locator(".vt-library input[type=search]");
  await search.fill("no-such-track");
  await pane.locator(".vt-library .vt-empty button").click();
  await expect(pane.locator(".vt-songs button")).toHaveCount(3);
  await expect(pane.locator(".vt-listening .va-play")).toBeVisible();
  await expect(pane.locator("audio[controls]")).toHaveCount(0);
  const save=pane.locator(".vs-apply-mix .an-save");
  await expect(save).toBeDisabled();
  await capture("music",pane);
  await pane.locator(".vt-listening .vt-accent").click();
  await expect(save).toBeEnabled();
  await open("effects");
  await expect(pane.locator(".vt-effects .va-transport output").first()).toHaveText("0.757s");
  await capture("effects",pane);
  await open("captions");
  await expect(pane.locator(".vt-narration textarea")).toBeHidden();
  const cue=pane.locator(".vt-cue textarea").first();
  await expect(cue).toHaveValue(scene.narration);
  await capture("captions",pane);
  await cue.fill("");
  await expect(save).toBeDisabled();
  await open("music");
  await pane.locator(".vt-preflight button").click();
  await expect(cue).toBeVisible();
  await cue.fill("字幕单独修改");
  await expect(save).toBeEnabled();
  await expect(pane.locator(".vt-narration textarea")).toHaveValue(scene.narration);
  await expect(copy).toHaveValue("调整右侧的年份\n");
  expect(errors).toEqual([]);
});
