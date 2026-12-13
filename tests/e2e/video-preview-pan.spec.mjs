import { test, expect } from "@playwright/test";
import sharp from "sharp";
import { previewDocument, sceneDocument, standaloneDocument } from "../../src/lib/domain/studio/animation-templates.js";

// Synthetic geometry only. No customer files, account, model or charged calls.
const lead={index:5,start:0,duration:34,html:"<div></div>",css:"",tracks:[]};
const pan={index:6,start:34,duration:6,ready:true,css:"",html:`
  <svg viewBox="0 0 1280 720" width="1280" height="720">
    <g id="scroll6">
      <circle cx="583" cy="360" r="30" fill="#0000ff"/>
      <g id="tang6"><rect x="1240" y="310" width="100" height="100" fill="#ff0000"/>
      <text x="1290" y="280" text-anchor="middle">618</text></g>
    </g>
  </svg>`,tracks:[
    {target:"#scroll6",start:1.91,duration:2.33,ease:"inOut",from:{x:0},to:{x:-330}},
    {target:"#tang6",start:3.48,duration:.76,from:{opacity:0,x:287,rotate:5},to:{opacity:1,x:0,rotate:0}},
  ]};
const end={...lead,index:7,start:40,duration:2,transition:"slide",html:'<div style="height:100%;background:#00ff00"></div>'};
const preview=previewDocument("html",sceneDocument([lead,pan,end],1280,720,42),false,"",42);

async function checkFrame(iframe, expected) {
  // Use rendered pixels, not a second implementation of the animation math.
  const {data,info}=await sharp(await iframe.screenshot({scale:"css"})).removeAlpha().raw().toBuffer({resolveWithObject:true});
  expect(info.width/info.height).toBeCloseTo(16/9,2);
  for (const [x,rgb] of expected) {
    const offset=(Math.floor(info.height/2)*info.width+Math.floor(info.width*x/1280))*info.channels;
    expect([...data.subarray(offset,offset+3)],`source x=${x}`).toEqual(rgb);
  }
}
const blue=[0,0,255],red=[255,0,0],white=[255,255,255],green=[0,255,0];
const settled=[[253,blue],[583,white],[920,red],[1000,red],[1260,white]];

test("a hidden SVG pan survives backward seeks, repeated pauses, resizing and standalone playback", async ({page},info)=>{
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:800,height:540});
  await page.setContent('<body style="margin:0"><iframe sandbox="allow-scripts" width="1280" height="720" style="display:none;transform-origin:0 0;transform:scale(.5);border:0"></iframe></body>');
  const iframe=page.locator("iframe");
  await iframe.evaluate((el,src)=>new Promise(resolve=>{
    const ready=event=>{
      if (event.source!==el.contentWindow || event.data?.type!=="ready") return;
      window.removeEventListener("message",ready);el.style.display="block";resolve();
    };
    window.addEventListener("message",ready);el.srcdoc=src;
  }),preview);
  const seek=(time,request)=>iframe.evaluate((el,msg)=>new Promise(resolve=>{
    const receive=event=>{
      if (event.source!==el.contentWindow || event.data?.request!==msg.request) return;
      window.removeEventListener("message",receive);resolve(event.data.time);
    };
    window.addEventListener("message",receive);el.contentWindow.postMessage(msg,"*");
  }),{type:"seek",time,request});
  expect(await seek(38.6,1)).toBe(38.6);
  await checkFrame(iframe,settled);
  expect(await seek(38.6,2)).toBe(38.6);
  await info.attach("sandbox-38.60",{body:await iframe.screenshot(),contentType:"image/png"});
  await seek(34.65,3);
  await checkFrame(iframe,[[583,blue],[253,white],[960,white]]);
  await seek(40.1,4);
  await checkFrame(iframe,[[253,blue],[1100,green]]);
  await iframe.evaluate(el=>{el.style.transform="scale(.625)";});
  await seek(38.6,5);
  await checkFrame(iframe,settled);

  await page.setContent(standaloneDocument(preview,1280,720));
  const slider=page.getByRole("slider");
  await expect(slider).toBeEnabled();
  await slider.evaluate(el=>{el.value="38.6";el.dispatchEvent(new Event("input"));});
  await expect.poll(()=>page.frames().find(frame=>frame.parentFrame())?.evaluate(()=>window.mainTimeline?.time())).toBe(38.6);
  await checkFrame(iframe,settled);
  await info.attach("standalone-38.60",{body:await iframe.screenshot(),contentType:"image/png"});
});
