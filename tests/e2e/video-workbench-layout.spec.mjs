import {test,expect} from "@playwright/test";
import {previewDocument,sceneDocument} from "../../src/lib/domain/studio/animation-templates.js";
import {renderScore} from "../../src/lib/video/animation-score.js";

// Render the real client route without a model, account media or paid writes.
// Keep the project deliberately small so changes in controls are easy to see.
const id="studio-layout-fixture";
const scene={index:1,shotId:"shot-1",ready:true,start:0,duration:6,title:"一枚简放不下的年代",
  voiceId:"fixture-voice",voiceDuration:3.272,
  narration:"公元二百三十年，谁在统治中国？",transition:"cut",description:"竹简上的年代",layers:[],fx:[]};
const voice=Buffer.from(renderScore([{sound:"tick",start:0,duration:.025,gain:0,note:60,endNote:60}],scene.voiceDuration));
const source={html:'<div id="date">230</div>',css:"",tracks:[]};
const scenes=Array.from({length:8},(_,i)=>({...scene,index:i+1,shotId:`shot-${i+1}`,start:i*scene.duration,
  title:i?`场景 ${i+1}`:scene.title,locked:i===7}));
const duration=scenes.length*scene.duration;
const preview=previewDocument("html",sceneDocument(scenes.map(row=>({...row,...source})),1280,720,duration,"outline"),false,"",duration);
const file={id:"layout-file",mode:"scenes",title:"历史长卷",scenes,preview,content:preview,
  sources:Object.fromEntries(scenes.map(row=>[`scenes/${row.index}.json`,JSON.stringify(source)])),
  effects:true,originalMusic:false,volume:.18,captions:"outline",score:[],locks:[]};
const assets=Array.from({length:9},(_,i)=>({id:`fixture-${i}`,name:`Cover ${i+1}`,kind:"upload",contentType:"image/png",width:640,height:360}));
const model={id:"director",label:"动画导演 · Long director name for Chinese and English projects (SVG / HTML)",
  pricing:{inputTokensPer1M:1,cachedInputTokensPer1M:1,outputTokensPer1M:2},styles:[],frameVision:true};
const snapshot={session:{id,name:file.title,kind:"html",ratio:"16:9",width:1280,height:720,duration,messages:[
  {id:"brief",role:"user",text:"讲讲中国历史"},
  {id:"plan",role:"assistant",kind:"script",plan:{title:file.title,scenes,captions:"outline"},estimate:[10,30]},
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
    const json=url.pathname.endsWith("/files")?file:url.pathname.endsWith("/media")?{assets,voices:[],imageCost:null}:
      url.pathname.endsWith("/export")?{jobs:[]}:url.searchParams.has("catalog")?{models:[model],voices:[]}:snapshot;
    return route.fulfill({json});
  });
  await page.route("**/api/assets/**",route=>route.fulfill({contentType:"image/png",
    body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64")}));
  await page.route("**/api/assets/fixture-voice*",route=>route.fulfill({contentType:"audio/wav",body:voice}));
  await page.route("**/api/video/music*",route=>route.fulfill({json:{tracks:[]}}));
  const zh=locale==="zh",width=isMobile?320:1440;
  await page.setViewportSize({width,height:isMobile?844:900});
  await page.goto(`/${locale}/animation/${id}`);
  await page.evaluate(theme=>document.documentElement.dataset.theme=theme,zh?"dark":"light");
  const studio=page.locator(".an-work"),prompt=studio.locator(".vs-prompt"),pane=studio.locator(".vs-inspector");
  const open=tool=>studio.locator(`[data-tool="${tool}"]`).click();
  const capture=async(name,element)=>{
    const overflow=await element.evaluate(node=>[node,...node.querySelectorAll(".vs-parameters,.vs-draft,.vs-compose-actions,.vt-artwork-tools,.vt-shelf-nav,.an-shelf-rows,.vt-mixer-fields,.vt-times,.vt-actions,.va-transport,.vt-songs,.vt-search,.vs-apply-mix")]
      .filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.className));
    expect(overflow).toEqual([]);
    await info.attach(`${name}-${locale}-${width}`,{body:await element.screenshot(),contentType:"image/png"});
  };
  await expect(studio.locator('[data-tool="captions"]')).toBeVisible();
  const outline=studio.locator(".vs-outline-card");
  await outline.locator("summary").click();
  await expect(outline.locator("li time").first()).toHaveText("6s");
  await capture("outline",outline);
  await studio.locator(".an-process-history summary").click();
  await expect(studio.locator(".an-process-history li small")).toHaveText(zh?"2 次":"2×");
  const copy=prompt.locator("textarea"),submit=prompt.locator('[type="submit"]');
  await expect(submit).toBeDisabled();
  await copy.fill("调整右侧的年份");
  await copy.press("Shift+Enter");
  await expect(copy).toHaveValue("调整右侧的年份\n");
  await expect(submit).toBeEnabled();
  const params=prompt.locator(".vs-parameters"),modelMenu=params.locator(".vs-director-chip");
  await expect(params.locator(":scope > button,:scope > .vs-director-chip > button")).toHaveCount(4);
  await expect(params.locator(":scope > button").first()).toContainText("16:9");
  await expect(prompt.locator(".vs-copy-count")).toHaveText(`${"调整右侧的年份\n".length}/2000`);
  await capture("prompt",prompt);
  await modelMenu.locator(":scope > button").click();
  await expect(modelMenu.getByRole("listbox")).toContainText(model.label);
  await page.keyboard.press("Escape");
  await expect(modelMenu.getByRole("listbox")).toBeHidden();
  await prompt.locator(".vs-scope-menu summary").click();
  await expect(prompt.locator(".an-fly[open] .an-pop")).toContainText(zh?"修改全片":"Edit whole film");
  await expect(prompt.locator(".vs-shot-picker button")).toHaveCount(scenes.length);
  await expect(prompt.locator(".vs-shot-picker button").last()).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(prompt.locator(".an-fly[open]")).toHaveCount(0);
  await prompt.locator(".vs-compose-actions > button[aria-expanded]").click();
  await expect(prompt).toHaveAttribute("data-expanded","true");
  await copy.press("Escape");
  await expect(prompt).toHaveAttribute("data-expanded","false");
  await expect(copy).toHaveValue("调整右侧的年份\n");

  const mobile=studio.locator(".an-mobile button"),views=studio.locator(".vs-view-switch button");
  if (isMobile) {
    await mobile.nth(1).click();
    const fit=studio.locator(".vs-timeline-zoom button").nth(1);
    await expect(fit).toBeVisible();
    await expect(fit).not.toHaveText("1×");
    const strip=studio.locator(".an-strip");
    await expect.poll(()=>strip.evaluate(node=>node.scrollWidth>node.clientWidth)).toBe(true);
    await fit.click();
    await expect(fit).toHaveText("1×");
    await fit.click();
    await expect(fit).not.toHaveText("1×");
  }
  await studio.locator(".vs-clock").click();
  const seconds=studio.locator(".vs-time-entry");
  await seconds.fill("38.60");
  await seconds.press("Enter");
  const frame=prompt.locator(".vs-frame-link strong");
  await expect(frame).toContainText("00:38.60");
  await (isMobile?mobile.nth(2):views.first()).click();
  await expect(frame).toContainText("00:38.60");
  await (isMobile?mobile.nth(1):views.last()).click();
  await expect(studio.locator(".vs-clock time")).toContainText("00:38.60");
  if (isMobile) await mobile.first().click();
  await expect(frame).toBeVisible();
  await expect(frame).toContainText("00:38.60");
  await expect(frame).toContainText(zh?"第 7 镜":"Shot 7");
  await capture("paused-prompt",prompt);
  await prompt.locator(".vs-frame-reference > button:last-child").click();
  await expect(frame).toHaveCount(0);
  await prompt.locator(".vs-scope-menu summary").click();
  await prompt.locator(".vs-shot-picker button").nth(2).click();
  await expect(prompt.locator(".vs-shot-context strong")).toContainText("3");
  await prompt.locator(".vs-scope-menu summary").click();
  await prompt.getByRole("button",{name:zh?"修改全片":"Edit whole film"}).click();
  await expect(prompt.locator(".vs-shot-context")).toHaveCount(0);
  await prompt.locator(".vs-scope-menu summary").click();
  await prompt.locator(".vs-shot-picker button").first().click();
  await prompt.locator(".vs-shot-context > button:last-child").click();

  await prompt.getByRole("button",{name:zh?"素材库":"Media library",exact:true}).click();
  const shelf=pane.locator(".an-media-shelf"),rows=shelf.locator(".an-shelf-rows article");
  await expect(shelf.locator(".an-file input[type=file]")).toHaveCount(1);
  await expect(pane.locator(".vt-history")).toBeHidden();
  await expect(rows).toHaveCount(6);
  await capture("assets",pane);
  await shelf.locator(".vt-shelf-nav [role=group] button").last().click();
  await expect(rows).toHaveCount(3);
  const filter=shelf.locator(".vt-find input[type=search]");
  await filter.fill("Cover");
  await expect(rows.first()).toContainText("Cover 1");
  await filter.fill("no-such-image");
  await expect(rows).toHaveCount(0);
  await shelf.locator(".vt-shelf-nav > button").click();
  await expect(rows).toHaveCount(6);
  await open("assets");
  await expect(copy).toBeVisible();
  await open("voice");
  const save=pane.locator(".vs-apply-mix .an-save");
  const undo=pane.getByRole("button",{name:zh?"撤销":"Undo",exact:true});
  const slider=name=>pane.getByRole("slider",{name,exact:true});
  const volume=slider(zh?"全片人声音量":"Narration volume");
  const gain=slider(zh?"本镜人声音量":"Shot gain");
  const offset=slider(zh?"本镜配音起点":"Voice start");
  await volume.scrollIntoViewIfNeeded();
  const box=await volume.boundingBox(),y=box.y+box.height/2;
  await page.mouse.move(box.x+box.width*.25,y);
  await page.mouse.down();
  try {
    await expect(volume).toHaveAttribute("aria-valuetext",/^2\d%$/);
    await page.mouse.move(box.x+box.width*.75,y-36,{steps:6});
    await expect(volume).toHaveAttribute("aria-valuetext",/^7\d%$/);
    await expect(save).toBeDisabled();
  } finally {
    await page.mouse.up();
  }
  await expect(volume).toHaveValue(/^0\.7\d$/);
  await expect(save).toBeEnabled();
  await undo.click();
  await expect(volume).toHaveValue("1");
  await expect(save).toBeDisabled();
  if (isMobile) await gain.tap();
  else await gain.click();
  await expect(gain).toHaveAttribute("aria-valuetext",/^5[01]%$/);
  await expect(volume).toHaveValue("1");
  await undo.click();
  await expect(gain).toHaveValue("1");
  await offset.scrollIntoViewIfNeeded();
  const timing=await offset.boundingBox();
  await offset.click({position:{x:timing.width-2,y:timing.height/2}});
  await expect(offset).toHaveValue("2.728");
  await expect(save).toBeEnabled();
  await undo.click();
  await expect(offset).toHaveValue("0");
  await volume.press("ArrowLeft");
  await expect(volume).toHaveValue("0.99");
  await undo.click();
  await expect(save).toBeDisabled();
  await open("music");
  const search=pane.locator(".vt-library input[type=search]");
  await search.fill("no-such-track");
  await pane.locator(".vt-library .vt-empty button").click();
  await expect(pane.locator(".vt-songs button")).toHaveCount(3);
  await expect(pane.locator(".vt-listening .va-play")).toBeVisible();
  await expect(pane.locator("audio[controls]")).toHaveCount(0);
  await expect(save).toBeDisabled();
  await capture("music",pane);
  await pane.locator(".vt-listening .vt-accent").click();
  await expect(pane.locator(".vt-history")).toBeVisible();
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
