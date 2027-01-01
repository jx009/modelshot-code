// @vitest-environment jsdom
import {useState} from "react";
import {act,cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import ManuscriptInput from "../../src/components/video/ManuscriptInput.jsx";
import {animationBrief} from "../../src/components/video/animation-creation.js";
import {sourceDraft} from "../../src/lib/video/writing-brief.js";

const {api,key}=vi.hoisted(()=>({api:vi.fn(),key:vi.fn()}));
vi.mock("@/lib/client-api",()=>({api,requestKey:key}));
const original="大家好，今天教大家制作月度图表。\n我们先打开表格，然后选择数据。";
const notes="配合截图放大光标。";
function Editor({shareSources=true,onSignIn,text=original}) {
  const [draft,setDraft]=useState(()=>sourceDraft({},text,notes,"lesson.txt","exact"));
  return <ManuscriptInput brief={animationBrief("html",draft,null,[],false)} {...{shareSources,onSignIn}}
    edit={patch=>setDraft(old=>({...old,...patch}))} setReading={vi.fn()}/>;
}
const click=name=>fireEvent.click(screen.getByRole("button",{name}));
const source=()=>screen.getByLabelText("Manuscript");
function lockWord() {
  const a=original.indexOf("月度图表");
  source().setSelectionRange(a,a+4);
  fireEvent.select(source());
  click("Lock selection");
  return [a,a+4];
}

beforeEach(()=>{
  key.mockReturnValueOnce("request-key-00001").mockReturnValue("request-key-00002");
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  HTMLDialogElement.prototype.close=function(){this.open=false;};
});
afterEach(()=>{cleanup();vi.resetAllMocks();});

async function launch(action=/Polish/,result) {
  api.mockResolvedValueOnce({cost:3}).mockImplementationOnce(()=>result);
  click("Edit script");
  await screen.findByText(/Success costs 3 credits/);
  expect(api).toHaveBeenCalledOnce();
  expect(api.mock.calls[0][1].body).toBeUndefined();
  click(action);
  return screen.getByRole("dialog");
}

it("opens immediately, toggles full screen while waiting, then edits and applies only the reviewed revision",async()=>{
  render(<Editor/>);
  const range=lockWord();
  const response=Promise.withResolvers();
  const dialog=await launch(/Polish/,response.promise);
  expect(within(dialog).getByRole("status").textContent).toMatch(/Polishing/);
  expect(api.mock.calls[1][1].body).toEqual({method:"rewrite",text:original,locks:[range],consent:true,cost:3});
  click("Full screen");
  expect(dialog.classList.contains("mt-full")).toBe(true);
  const next="我们来做一张月度图表。\n先打开表格，再选择数据。";
  await act(async()=>response.resolve({text:next,locks:[[6,10]]}));
  expect(source().value).toBe(original);
  expect(dialog.querySelectorAll("mark[data-kind=lock]").length).toBeGreaterThanOrEqual(2);
  expect(dialog.querySelector("mark[data-kind=del]")).toBeTruthy();
  expect(dialog.querySelector("mark[data-kind=add]")).toBeTruthy();
  click("Edit");
  const editor=within(dialog).getByLabelText("Polished script");
  fireEvent.change(editor,{target:{value:next.replace("月度","年度")}});
  expect(within(dialog).getByRole("alert").textContent).toContain("locked");
  expect(editor.value).toBe(next);
  const final="大家好，"+next;
  fireEvent.change(editor,{target:{value:final}});
  click("Exit full screen");
  expect(editor.value).toBe(final);
  click("Done");
  click("Full screen");
  fireEvent(dialog,new Event("cancel",{cancelable:true}));
  expect(screen.getByRole("dialog")).toBe(dialog);
  expect(dialog.classList.contains("mt-full")).toBe(false);
  click("Use polished script");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(source().value).toBe(final);
  expect(screen.getByRole("button",{name:"Verbatim",pressed:true})).toBeTruthy();
  expect(screen.getByLabelText("Production notes").value).toBe(notes);
  expect(screen.getByRole("button",{name:"Unlock passage 1"}).textContent).toBe("月度图表");
  click("Restore previous");
  expect(source().value).toBe(original);
  expect(screen.getByRole("button",{name:"Unlock passage 1"}).textContent).toBe("月度图表");
  expect(api).toHaveBeenCalledTimes(2);
});

it("cancels a long script and ignores a response that arrives after closing",async()=>{
  const text=original.repeat(120);
  render(<Editor text={text}/>);
  const response=Promise.withResolvers();
  const dialog=await launch(/Summarize/,response.promise);
  expect(dialog.querySelector(".mt-copy").textContent).toBe(text);
  expect(api.mock.calls[1][1].body.method).toBe("summary");
  click("Full screen");
  click("Cancel generation");
  expect(api.mock.calls[1][1].signal.aborted).toBe(true);
  await act(async()=>response.resolve({text:"新稿",locks:[]}));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(source().value).toBe(text);
  expect(document.activeElement).toBe(screen.getByRole("button",{name:"Edit script"}));
});

it.each([/Polish/,/Summarize/])("keeps the original visible and disables revision actions while %s is pending or failed",async action=>{
  render(<Editor/>);
  const response=Promise.withResolvers();
  const dialog=await launch(action,response.promise);
  const comparison=within(dialog);
  expect(comparison.getByRole("status")).toBeTruthy();
  expect(comparison.queryByRole("button",{name:/^Edit$|^Use /})).toBeNull();
  expect(api.mock.calls[1][1].signal.aborted).toBe(false);
  await act(async()=>response.reject(Object.assign(new Error(),{code:"INVALID_MANUSCRIPT_EDIT",status:502})));
  expect(comparison.getByRole("alert").textContent).toContain("incomplete");
  expect(comparison.queryByRole("button",{name:/^Edit$|^Use /})).toBeNull();
  expect(dialog.querySelector(".mt-copy").textContent).toBe(original);
  click("Keep original");
  expect(source().value).toBe(original);
  expect(screen.getByLabelText("Production notes").value).toBe(notes);
});

it("retries a lost response with the original billing key and discards a successful summary on request",async()=>{
  render(<Editor/>);
  const response=Promise.withResolvers();
  await launch(/Summarize/,response.promise);
  await act(async()=>response.reject(new Error("network")));
  api.mockResolvedValueOnce({text:"怎么画图。",locks:[]});
  click("Retry");
  await screen.findByText("Use adapted script");
  expect(api.mock.calls[2][1].key).toBe(api.mock.calls[1][1].key);
  expect(key).toHaveBeenCalledOnce();
  click("Keep original");
  expect(source().value).toBe(original);
});

it("does not send text or a quote request if sharing is off or the author is a guest",()=>{
  render(<Editor shareSources={false}/>);
  click("Edit script");
  expect(screen.getByText(/Allow sharing/)).toBeTruthy();
  cleanup();
  const signIn=vi.fn();
  render(<Editor onSignIn={signIn}/>);
  click("Edit script");
  expect(signIn).toHaveBeenCalledOnce();
  expect(api).not.toHaveBeenCalled();
});

it("restores keyboard focus on Escape and retains the exact lock across Windows line breaks",async()=>{
  const text="第一行。\r\n第二行。";
  render(<Editor text={text}/>);
  source().setSelectionRange(5,8);
  fireEvent.select(source());
  click("Lock selection");
  expect(screen.getByRole("button",{name:"Unlock passage 1"}).textContent).toBe("第二行");
  expect(document.querySelector(".ms-lock-marks mark").textContent).toBe("第二行");
  api.mockResolvedValueOnce({cost:1});
  click("Edit script");
  await screen.findByRole("button",{name:/Polish/});
  expect(document.activeElement).toBe(screen.getByRole("group",{name:"Edit script"}));
  fireEvent.keyDown(document.activeElement,{key:"Escape"});
  expect(screen.queryByRole("button",{name:/Polish/})).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button",{name:"Edit script"}));
  expect(api).toHaveBeenCalledOnce();
});
