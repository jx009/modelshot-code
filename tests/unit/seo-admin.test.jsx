// @vitest-environment jsdom
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react";
import SeoAdmin from "@/app/[locale]/admin/seo/page";
import PublishFilm from "@/components/video/PublishFilm";

const api=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/client-api",()=>({api,requestKey:()=>"operation-key-1234"}));

const version="2026-12-10T14:00:00.000Z";
const film={id:"video-1",status:"pending",locale:"zh",title:"风筝为什么会飞",summary:"通过一张受力图讲解风筝飞行原理。",
  updatedAt:version,consentAt:version,tool:"science-video",video:{expiresAt:"2026-12-16T00:00:00.000Z"}};
const requests=()=>api.mock.calls.filter(([,args])=>args?.method==="PATCH" || args?.method==="POST");

beforeEach(()=>{
  api.mockReset().mockImplementation(async(url,args)=>{
    if(args?.method) return {ok:true};
    if(url.includes("tab=report")) return {rows:[{source:"百度",landing:"/zh",visits:8,registered:3,paid:1}],
      revenue:[{currency:"cny",minor:"388"},{currency:"usd",minor:"19"}]};
    if(url.includes("tab=guides")) return {now:Date.parse(version),rows:[],covers:[]};
    if(url.includes("tab=films")) return {now:Date.parse(version),rows:[url.includes("status=published")?{...film,status:"published"}:film]};
    return {current:null,exportId:"mp4file"};
  });
});
afterEach(()=>{cleanup();vi.restoreAllMocks();});

test("the report keeps currencies separate and analyzes the CSV entirely on the admin's device",async()=>{
  render(<SeoAdmin/>);
  expect(await screen.findByText("CNY 3.88")).toBeTruthy();
  expect(screen.getByText("USD 0.19")).toBeTruthy();
  const count=api.mock.calls.length;
  fireEvent.change(screen.getByLabelText("选择 CSV"),{target:{files:[{size:80,text:async()=>"查询,点击次数,展示次数,排名\n手绘图解,11,50,6"}]}});
  expect(await screen.findByText("22.00%")).toBeTruthy();
  expect(screen.getByText("手绘图解")).toBeTruthy();
  expect(api.mock.calls).toHaveLength(count);
});
test("an editor can save a new unpublished guide with the selected tool",async()=>{
  render(<SeoAdmin/>);
  fireEvent.click(screen.getByText("教程管理"));
  fireEvent.click(await screen.findByText("新增文章"));
  for (const [name,value] of [[/SEO 标题/,"风筝制作"],[/搜索描述/,"用一张受力图来讲解风筝是怎么飞起来的"],[/网址短名/,"kite"],[/正文，/,"示例教程内容".repeat(15)],[/关联工具/,"/tools/science-video"]])
    fireEvent.change(screen.getByLabelText(name),{target:{value}});
  fireEvent.click(screen.getByText("保存草稿"));
  await screen.findByText("已保存");
  expect(requests()).toHaveLength(1);
  expect(requests()[0][1]).toMatchObject({method:"PATCH",key:"operation-key-1234",body:{action:"guide",guide:{title:"风筝制作",slug:"kite",publishAt:null,tool:"/tools/science-video"}}});
});
test("a review cannot publish before a frame is available and removal requires confirmation",async()=>{
  const confirm=vi.spyOn(window,"confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<SeoAdmin/>);
  fireEvent.click(screen.getByText("作品审核"));
  fireEvent.click(await screen.findByText("通过并发布"));
  expect(screen.getByText(/请先播放视频/)).toBeTruthy();
  expect(requests()).toHaveLength(0);
  fireEvent.click(screen.getByText("已发布"));
  const remove=await screen.findByText("下架");
  fireEvent.click(remove);
  expect(requests()).toHaveLength(0);
  fireEvent.click(remove);
  expect(confirm).toHaveBeenCalledTimes(2);
  await screen.findByText("已保存");
  expect(requests()[0][1].body).toMatchObject({action:"remove",id:film.id,updatedAt:version});
});
test("submission is blank by default and requires a valid export and explicit permission",async()=>{
  render(<PublishFilm zh runId="r"/>);
  const title=await screen.findByLabelText("公开标题");
  const transcript=screen.getByLabelText(/公开逐字稿/);
  expect(title.value).toBe("");
  expect(transcript.value).toBe("");
  fireEvent.change(title,{target:{value:film.title}});
  fireEvent.change(screen.getByLabelText("作品简介"),{target:{value:film.summary}});
  const send=screen.getByText("提交公开审核");
  fireEvent.click(send);
  expect(requests()).toHaveLength(0);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(send);
  await waitFor(()=>expect(requests()).toHaveLength(1));
  expect(requests()[0][1].body).toMatchObject({action:"submit",runId:"r",exportId:"mp4file",consent:true,transcript:""});
  await screen.findByLabelText("公开标题");
});
test("the owner can withdraw an expired submission without exporting again",async()=>{
  api.mockResolvedValueOnce({current:{...film,expired:true},exportId:null});
  render(<PublishFilm zh runId="r"/>);
  expect(await screen.findByText(/无法继续审核/)).toBeTruthy();
  fireEvent.click(screen.getByText("撤回投稿"));
  await screen.findByLabelText("公开标题");
  expect(requests()[0][1].body).toEqual({action:"withdraw",id:film.id,runId:"r",updatedAt:version});
});
