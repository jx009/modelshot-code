// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {useState} from "react";
import {ArtEdit,ImageBudget,useArtQuote} from "../../src/components/video/IllustrationControls.jsx";
import {embedPlates,ownerBridge} from "../../src/lib/video/plate-player.js";
import AnimationLauncher from "../../src/components/video/AnimationLauncher.jsx";
import { VideoDraftProvider } from "../../src/components/video/VideoDrafts.jsx";

const { api, push } = vi.hoisted(() => ({ api: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/client-api", () => ({ api, requestKey: () => "request" }));
vi.mock("@/lib/studio/project-list", () => ({ invalidateProjectLists: vi.fn() }));
vi.mock("@/hooks/useNavigationRouter", () => ({ useNavigationRouter: () => ({ push }) }));
vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({}) }));
vi.mock("@/components/video/LauncherVoices", () => ({ default: () => null }));
vi.mock("@/components/animation/AnimationStyles", () => ({
  default: ({ styles, onChange, allowGroup }) =>
    <button type="button" data-groups={allowGroup} onClick={()=>onChange(styles[0]?.id)}>Pick template</button>
}));
vi.mock("@/components/video/FrameParameters", () => ({
  default: () => null, SoundParameter: () => null,
  FilmParameter: ({ variant, title, children }) => (title==="Illustration settings" || ["writing","styles"].includes(variant)) ? children(() => {}) : null,
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); api.mockReset(); vi.clearAllMocks(); });

it.each(["html","svg"])("sends the active channel template with the %s request and preserves the user's text",async mode=>{
  const template={id:"chalk",en:"Blackboard",zh:"黑板",brief:"Draw in chalk. ".repeat(32),paper:"#123456",ink:"#ffffff",accent:"#00ff00"};
  const onStyles=vi.fn();
  api.mockResolvedValueOnce({account:"a",models:[{id:"director",label:"Director",terms:"v1",audioInspection:true,pricing:{estimatePerCall:[1,2]},styles:[template]}],
    voices:[{managed:true,provider:"v",defaultVoice:"speaker",voices:[{id:"speaker"}],quote:"offer",cost:1}]})
    .mockResolvedValueOnce({sessionId:"session"});
  render(<VideoDraftProvider userId="a">
    <AnimationLauncher account="a" mode={mode} modes={[mode]} visible setBusy={vi.fn()} onStyles={onStyles}/>
  </VideoDraftProvider>);
  await waitFor(()=>expect(onStyles).toHaveBeenCalledWith({account:"a",styles:[template]}));
  const prompt="画一条弧线";
  fireEvent.change(screen.getByLabelText("Video prompt"),{target:{value:prompt}});
  const pick=screen.getByRole("button",{name:"Pick template"});
  expect(pick.dataset.groups).toBe(String(mode==="html"));
  fireEvent.click(pick);
  expect(api).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button",{name:"Start creating"}));
  await waitFor(()=>expect(push).toHaveBeenCalledWith("/animation/session"));
  const body=api.mock.calls[1][1].body;
  expect(body).toMatchObject({kind:mode,prompt});
  if (mode==="svg") {
    expect(screen.queryByText("Illustrated")).toBeNull();
    expect(body.illustration).toBeUndefined();
    expect(body.style).toBeUndefined();
    expect(body.direction).toContain(template.paper);
    expect(body.direction).toContain("Draw in chalk");
    expect(body.direction.length).toBeLessThanOrEqual(360);
  } else {
    expect(body.style).toBe(template.id);
    expect(body.direction).toBeUndefined();
  }
});

async function open(mode = "Verbatim", enabled = true) {
  vi.stubGlobal("scrollTo", vi.fn());
  api.mockResolvedValueOnce({
    account: "a", backgroundEnabled: enabled, backgroundReady: false,
    models: [{ id: "director", label: "Director", terms: "v1", pricing: { estimatePerCall: [1, 2] }, audioInspection: true }],
    voices: [{ managed: true, provider: "v", defaultVoice: "speaker", voices: [{ id: "speaker" }], quote: "offer", cost: 1 }],
  }).mockResolvedValueOnce({ sessionId: "session" });
  render(<VideoDraftProvider userId="a">
    <AnimationLauncher account="a" mode="html" modes={["html"]} visible setBusy={vi.fn()} />
  </VideoDraftProvider>);
  fireEvent.click(screen.getByRole("button", { name: new RegExp(mode) }));
  if (mode==="Write from brief") fireEvent.click(screen.getByRole("button",{name:"Add script"}));
  const editor = screen.getByLabelText("Manuscript");
  fireEvent.change(editor, { target: { value: "你好，欢迎来到来塔绘梦。" } });
  const share = await screen.findByRole("checkbox", { name: /Share Manuscript with Director/ });
  const background = screen.queryByRole("checkbox", { name: /Continue production and billing/ });
  return { editor, share, background, start: screen.getByRole("button", { name: "Start creating" }) };
}

it.each(["Verbatim", "Write from brief"])("shares by default for %s, always runs on the server and only submits on explicit start", async mode => {
  const { share, background, start } = await open(mode);
  expect(share.checked).toBe(true);
  // Server production is not a choice.
  expect(background).toBeNull();
  expect(screen.getByText("Runs in the background and bills after you leave")).toBeTruthy();
  expect(start.disabled).toBe(false);
  expect(api).toHaveBeenCalledOnce();
  fireEvent.click(start);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/animation/session"));
  expect(api.mock.calls[1][1].body).toMatchObject({
    background: true, autoApprove: false, manuscript: { consent: true, text: "你好，欢迎来到来塔绘梦。" },
  });
});

it("keeps the sharing choice after editing and never sends a manuscript with sharing off", async () => {
  const { editor, share, start } = await open();
  fireEvent.click(share);
  fireEvent.change(editor, { target: { value: "修改后的稿件。" } });
  expect(share.checked).toBe(false);
  expect(start.disabled).toBe(true);
  fireEvent.click(start);
  expect(api).toHaveBeenCalledOnce();
  fireEvent.click(share);
  fireEvent.click(start);
  await waitFor(() => expect(push).toHaveBeenCalledOnce());
  expect(api.mock.calls[1][1].body).toMatchObject({ background: true, manuscript: { text: "修改后的稿件。" } });
});

it("does not enable background billing when disabled on the server", async () => {
  const { start } = await open("Verbatim", false);
  expect(screen.queryByText("Runs in the background and bills after you leave")).toBeNull();
  fireEvent.click(start);
  await waitFor(() => expect(push).toHaveBeenCalledOnce());
  expect(api.mock.calls[1][1].body.background).toBe(false);
});

it("flags excess characters, speech duration and notes immediately without clipping or creating a task",async()=>{
  const {editor,start}=await open();
  for (const [length,reason] of [[7001,/7001.*7000/],[7000,/30-minute/]]) {
    const value="文".repeat(length);
    fireEvent.change(editor,{target:{value}});
    expect(screen.getByRole("alert").textContent).toMatch(reason);
    expect(editor.value).toBe(value);
    expect(editor.getAttribute("aria-invalid")).toBe("true");
    expect(start.disabled).toBe(true);
    fireEvent.click(start);
  }
  fireEvent.change(editor,{target:{value:"短稿。"}});
  expect(screen.queryByRole("alert")).toBeNull();
  const notes=screen.getByLabelText("Production notes");
  fireEvent.change(notes,{target:{value:"文".repeat(4001)}});
  expect(screen.getByRole("alert").textContent).toContain("4000");
  expect(notes.value).toHaveLength(4001);
  expect(start.disabled).toBe(true);
  fireEvent.change(notes,{target:{value:"改成短片"}});
  expect(start.disabled).toBe(false);
  expect(api).toHaveBeenCalledOnce();
});

it("explains the two limits for a long mixed input and blocks an oversized paste before submission",async()=>{
  await open();
  fireEvent.click(screen.getByRole("button",{name:"Remove script"}));
  const field=screen.getByLabelText("Video prompt");
  const value="请按原稿制作。"+"字".repeat(7000);
  fireEvent.change(field,{target:{value}});
  expect(screen.getByText(/7000 characters of source/)).toBeTruthy();
  expect(fireEvent.paste(field,{clipboardData:{getData:()=>"字".repeat(4100)}})).toBe(false);
  expect(screen.getByRole("alert").textContent).toContain("11000");
  expect(field.value).toBe(value);
  expect(api).toHaveBeenCalledOnce();
});

it("keeps visible labels attached to the right fields and matches the hints to the writing mode", async () => {
  const { editor } = await open();
  const notes = screen.getByRole("textbox", { name: "Production notes", description: /Optional.*Excluded from narration/ });
  expect(screen.getByText("Production notes").control).toBe(notes);
  expect(screen.getByText("Manuscript").control).toBe(editor);
  expect(screen.getByRole("textbox", { name: "Manuscript", description: "Required" })).toBe(editor);
  expect(editor.getAttribute("aria-required")).toBe("true");
  expect(notes.placeholder).not.toMatch(/summary/i);
  expect(editor.placeholder).toMatch(/exact narration/i);
  expect(screen.getByRole("button",{name:"Edit script"})).toBeTruthy();
  fireEvent.click(screen.getByRole("button", {name:"Write from brief"}));
  expect(screen.queryByRole("button",{name:"Edit script"})).toBeNull();
  expect(notes.placeholder).toMatch(/friendly/i);
  expect(editor.placeholder).toMatch(/article/i);
  expect(editor.placeholder).toMatch(/outline/i);
  expect(editor.value).toBe("你好，欢迎来到来塔绘梦。");
  expect(api).toHaveBeenCalledOnce();
});

it("preserves explicitly separate fields even when the source sounds like an instruction",async()=>{
  const {editor,start}=await open("Write from brief");
  const notes=screen.getByLabelText("Production notes");
  const text="帮我总结这篇文章：\n\n我学画画时犯过一个错误。";
  fireEvent.change(notes,{target:{value:"面向初学者"}});
  fireEvent.change(editor,{target:{value:text}});
  expect(screen.queryByText("Separate instructions")).toBeNull();
  expect(notes.value).toBe("面向初学者");
  expect(editor.value).toBe(text);
  fireEvent.click(start);
  await waitFor(()=>expect(push).toHaveBeenCalledOnce());
  expect(api.mock.calls[1][1].body).toMatchObject({prompt:"面向初学者",writing:{consent:true},manuscript:{level:"auto",text}});
});

it.each(["Verbatim","Write from brief"])("handles pasted screenshots in %s without losing production notes",async mode=>{
  const {editor}=await open(mode);
  const notes=screen.getByLabelText("Production notes");
  fireEvent.change(notes,{target:{value:"面向初学者"}});
  editor.select();
  const article="第一步，打开画板。\n![面板](./board.png)";
  expect(fireEvent.paste(editor,{clipboardData:{getData:()=>article}})).toBe(false);
  expect(await screen.findByText("1 screenshot")).toBeTruthy();
  expect(editor.value).toBe("第一步，打开画板。");
  expect(notes.value).toBe("面向初学者");
  expect(screen.getByRole("button",{name:mode,pressed:true})).toBeTruthy();
  expect(api).toHaveBeenCalledOnce();
});

it("does not overwrite locked passages or fetch pasted pictures before unlocking",async()=>{
  const {editor}=await open();
  editor.setSelectionRange(0,2);
  fireEvent.select(editor);
  fireEvent.click(screen.getByRole("button",{name:"Lock selection"}));
  editor.select();
  const text="另一份稿子。\n![](https://cdn.example.com/board.png)";
  expect(fireEvent.paste(editor,{clipboardData:{getData:()=>text}})).toBe(false);
  expect(screen.getByRole("alert").textContent).toContain("Unlock passages");
  expect(editor.value).toBe("你好，欢迎来到来塔绘梦。");
  expect(screen.getByRole("button",{name:"Unlock passage 1"}).textContent).toBe("你好");
  expect(screen.queryByRole("region",{name:"Screenshots"})).toBeNull();
  expect(api).toHaveBeenCalledOnce();
});

it("keeps a typed brief in one field through submission",async()=>{
  const {start}=await open();
  fireEvent.click(screen.getByRole("button",{name:"Remove script"}));
  const field=screen.getByLabelText("Video prompt");
  const brief="请总结下文\n原文：非常短的经历。";
  for (const c of brief) fireEvent.change(field,{target:{value:field.value+c}});
  expect(screen.getByLabelText("Video prompt")).toBe(field);
  expect(screen.queryByLabelText("Manuscript")).toBeNull();
  fireEvent.click(start);
  await waitFor(()=>expect(push).toHaveBeenCalledOnce());
  expect(api.mock.calls[1][1].body.manuscript).toBeUndefined();
  expect(api.mock.calls[1][1].body.prompt).toBe(brief);
});

it("leaves mixed paste, separators and trailing instructions intact and waits for explicit consent",async()=>{
  const {start}=await open();
  fireEvent.click(screen.getByRole("button",{name:"Remove script"}));
  const text="帮我把这篇文章做成视频，总结优化，而不是原封不动按照原文：\n\n"+"大家好，我是小 Love。我的经历只代表个人观察。".repeat(180)+"\n保持第一人称。";
  const field=screen.getByLabelText("Video prompt");
  expect(field.maxLength).toBe(11000);
  expect(fireEvent.paste(field,{clipboardData:{getData:()=>text}})).toBe(true);
  fireEvent.change(field,{target:{value:text}});
  expect(screen.queryByLabelText("Manuscript")).toBeNull();
  const consent=screen.getByRole("checkbox",{name:/Share Video prompt/});
  fireEvent.click(consent);
  expect(start.disabled).toBe(true);
  fireEvent.click(consent);
  fireEvent.click(start);
  await waitFor(()=>expect(push).toHaveBeenCalledOnce());
  expect(api.mock.calls[1][1].body).toMatchObject({prompt:text,writing:{consent:true},storyPass:true,autoApprove:false});
});

it("switches visual formats without losing the manuscript, and quotes art only at review",async()=>{
  const {editor,start}=await open();
  const before=editor.value;
  const modes=within(screen.getByRole("group",{name:"Video mode"}));
  const choose=name=>fireEvent.click(modes.getByRole("button",{name}));
  choose("Illustrated");
  expect(modes.getByRole("button",{pressed:true}).textContent).toContain("Illustrated");
  expect(screen.queryByText("Pick template")).toBeNull();
  const styles=()=>within(screen.getByRole("group",{name:"Art style"}));
  const density=()=>within(screen.getByRole("group",{name:"Image frequency"}));
  expect(styles().getAllByRole("button")).toHaveLength(8);
  expect(density().getAllByRole("button")).toHaveLength(3);
  fireEvent.click(styles().getByRole("button",{name:"Ink wash"}));
  fireEvent.click(density().getByRole("button",{name:/Economy/}));
  choose("HTML video");
  expect(screen.getByText("Pick template")).toBeTruthy();
  expect(screen.queryByRole("group",{name:"Art style"})).toBeNull();
  choose("Illustrated");
  expect(styles().getByRole("button",{pressed:true}).textContent).toBe("Ink wash");
  expect(density().getByRole("button",{pressed:true}).textContent).toContain("Economy");
  expect(editor.value).toBe(before);
  expect(api).toHaveBeenCalledOnce();
  fireEvent.click(start);
  await waitFor(()=>expect(push).toHaveBeenCalledOnce());
  const body=api.mock.calls[1][1].body;
  expect(body).toMatchObject({kind:"html",manuscript:{text:before},illustration:{style:"wash",density:"economy"},autoApprove:false});
  expect(body.style).toBeUndefined();
  expect(body.direction).toBeUndefined();
});

it("shows a hard image budget separately from narration and bills a redraw only after clicking it",async()=>{
  const offer={generate:3,edit:5,terms:"terms",references:true};
  api.mockResolvedValueOnce(offer);
  const value={style:"ink",density:"standard"};
  const save=vi.fn(),choose=vi.fn(),seek=vi.fn();
  const file={illustration:{anchors:{cast:"c"},bible:{cast:"person"}},sources:{"scenes/1.json":JSON.stringify({pieces:[{length:5},{length:7}]})}};
  const scene={shotId:"shot1",index:1,panels:[0,1].map(i=>({imageId:"img"+i,illustration:{move:"left",x:20,y:30,amount:15,picture:"Park",cast:true}}))};
  function Editor() {
    const [density,changeDensity]=useState(value.density);
    const quote=useArtQuote("16:9",true);
    return <><ImageBudget rows={[{duration:12}]} {...{quote,changeDensity}} zh value={{...value,density}}/>
      <ArtEdit {...{file,scene,save,choose,seek,quote}} index={0} current={scene.panels} zh/></>;
  }
  render(<Editor/>);
  expect(await screen.findByText("生图最多 16 积分")).toBeTruthy();
  fireEvent.change(screen.getByRole("combobox",{name:/画面密度/}),{target:{value:"rich"}});
  expect(screen.getByText("生图最多 21 积分")).toBeTruthy();
  fireEvent.change(screen.getByRole("combobox",{name:/画面密度/}),{target:{value:"standard"}});
  expect(screen.getByText("生图最多 16 积分")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"画面 2"}));
  expect(choose).toHaveBeenCalledWith(1);
  expect(seek).toHaveBeenCalledWith(5);
  fireEvent.change(screen.getByRole("combobox",{name:/镜头运动/}),{target:{value:"in"}});
  fireEvent.click(screen.getByRole("button",{name:/保存运镜/}));
  expect(save.mock.calls[0][0]).toMatchObject({shotId:"shot1",part:0,move:"in"});
  expect(save.mock.calls[0][0].redraw).toBeUndefined();
  const redraw=await screen.findByRole("button",{name:/只重绘这一幅 · 5 积分/});
  fireEvent.change(screen.getByRole("textbox"),{target:{value:" Rainy park "}});
  fireEvent.click(redraw);
  expect(save.mock.calls[1][0].redraw).toEqual({terms:"terms",price:5,picture:"Rainy park"});
  expect(api).toHaveBeenCalledOnce();
});
it("loads only known picture slots for the active sandbox and embeds their bytes in offline HTML",async()=>{
  const fetch=vi.fn(async()=>({ok:true,headers:new Headers({"content-type":"image/webp"}),blob:async()=>new Blob(["frame"],{type:"image/webp"})}));
  vi.stubGlobal("fetch",fetch);
  const frame={contentWindow:{postMessage:vi.fn()}},pictures={privateId:"plate:0"};
  const close=ownerBridge(frame,pictures);
  const request=(source,slot)=>window.dispatchEvent(new MessageEvent("message",{source,data:{type:"need-picture",slot}}));
  try {
    request(window,0);request(frame.contentWindow,1);
    expect(fetch).not.toHaveBeenCalled();
    request(frame.contentWindow,0);request(frame.contentWindow,0);
    await waitFor(()=>expect(frame.contentWindow.postMessage).toHaveBeenCalledWith({type:"film-picture",slot:0,src:"data:image/webp;base64,ZnJhbWU="},"*"));
    expect(fetch).toHaveBeenCalledOnce();
    const html=await embedPlates('const pictures={"image0":"plate:0"}',pictures);
    expect(html).toBe('const pictures={"image0":"data:image/webp;base64,ZnJhbWU="}');
  } finally {close();}
  request(frame.contentWindow,0);
  expect(fetch).toHaveBeenCalledTimes(2);
});
