import {beforeEach,expect,test,vi} from "vitest";
import {changePublication,filmInput,moderateFilm,publicFilms,publishedMedia,publicationStatus} from "@/lib/server/published-films";
import {searchListing} from "@/lib/server/search-listing";
import {GET as adminRead,PATCH as adminWrite} from "@/app/api/admin/seo/route";
import {guideSchema,listedGuides,saveGuide} from "@/lib/server/seo-guides";
import {GET as sitemap} from "@/app/published-sitemap.xml/route";
import {GET as stream} from "@/app/api/public-films/[id]/[part]/route";
import {searchArrival} from "@/lib/seo/referrals";
import {parseSearchTable} from "@/lib/seo/search-csv";
import {searchReport} from "@/lib/server/search-report";
import {POST as signup} from "@/app/api/search-arrival/route";
import {expireOne} from "@/workers/animation-export-queue.mjs";

const mocks=vi.hoisted(()=>({
  access:vi.fn(),admin:vi.fn(),stream:vi.fn(),remove:vi.fn(),audit:vi.fn(),image:vi.fn(),db:{
    videoOperation:{findFirst:vi.fn(),updateMany:vi.fn()},
    publishedFilm:{findMany:vi.fn(),findFirst:vi.fn(),findUnique:vi.fn(),createMany:vi.fn(),updateMany:vi.fn()},
    seoGuide:{findMany:vi.fn(),updateMany:vi.fn(),create:vi.fn()},
    searchArrival:{groupBy:vi.fn(),upsert:vi.fn()},searchSignup:{createMany:vi.fn()},user:{findUnique:vi.fn()},$queryRaw:vi.fn(),
  },
}));
vi.mock("@/lib/prisma",()=>({prisma:mocks.db}));
vi.mock("@/lib/admin-auth",()=>({requireAdmin:mocks.admin}));
vi.mock("@/lib/domain/identity/admin-operation",()=>({auditedOperation:mocks.audit}));
vi.mock("@/lib/server/public-gallery",()=>({renderedGallery:async()=>({items:[{id:"cover",title:"海浪",prompt:"private"}]})}));
vi.mock("sharp",()=>({default:mocks.image}));
vi.mock("next/server",()=>({connection:vi.fn()}));
vi.mock("next/navigation",()=>({notFound:()=>{throw new Error("NOT_FOUND");}}));
vi.mock("@/lib/require-user",()=>({requireUser:async()=>({id:"user"})}));
vi.mock("@/lib/domain/identity/rate-limit",()=>({rateLimit:vi.fn()}));
vi.mock("@/lib/server/search-catalog",()=>({publicAccess:mocks.access}));
vi.mock("@/lib/domain/studio/animation-exports",()=>({exportKey:(owner,id,attempt)=>[owner,id,attempt].join("/")}));
vi.mock("@/lib/infra/storage/s3",()=>({objectStorage:()=>({stream:mocks.stream,delete:mocks.remove})}));
vi.mock("@/lib/domain/studio/video-node-status",()=>({checkRenderNode:vi.fn()}));
vi.mock("@/lib/domain/studio/animation-agent",()=>({renderSavedVersion:vi.fn()}));
vi.mock("@/lib/domain/studio/animation-render",()=>({renderProgress:vi.fn(),rendererEnabled:()=>false}));
vi.mock("@/lib/creation/access",()=>({getCreationEnv:vi.fn(),assertCreationAccess:vi.fn()}));
const {db}=mocks;
const film={runId:"run1",exportId:"export1",action:"submit",consent:true,locale:"zh",title:"春天的旅程",summary:"和家人一起去郊游的路线图",tool:"map-video"};
const version=new Date().toISOString();
const media={runId:"r",exportId:"e",ownerId:"u",video:{runId:"r",run:{userId:"u"},attempt:1,resultBytes:10}};
beforeEach(()=>{
  vi.resetAllMocks();
  mocks.access.mockResolvedValue({animation:true});
  mocks.admin.mockResolvedValue({user:{id:"reviewer"}});
  mocks.audit.mockImplementation(async (actor,key,action,input,mutate)=>mutate(db));
  db.videoOperation.findFirst.mockResolvedValue({id:"export1"});
  db.publishedFilm.createMany.mockResolvedValue({count:1});
  db.publishedFilm.updateMany.mockResolvedValue({count:1});
  db.publishedFilm.findMany.mockResolvedValue([]);
  db.seoGuide.findMany.mockResolvedValue([]);
});
test("only an explicit opt-in for the exact completed MP4 can create a pending review",async()=>{
  for(const extra of [{consent:false},{prompt:"private"},{status:"published"},{tool:"../admin"},{exportId:""}])
    expect(filmInput.safeParse({...film,...extra}).success).toBe(false);
  await changePublication("author",filmInput.parse(film));
  expect(db.videoOperation.findFirst.mock.calls[0][0].where).toMatchObject({
    id:"export1",runId:"run1",saved:true,status:"succeeded",stage:"export",run:{userId:"author",status:"completed"},expiresAt:{gt:expect.any(Date)}});
  const data=db.publishedFilm.createMany.mock.calls[0][0].data[0];
  expect(data).toMatchObject({ownerId:"author",status:"pending",publishedAt:null,poster:null,transcript:null});
  expect(data).not.toHaveProperty("prompt");
  db.videoOperation.findFirst.mockResolvedValueOnce(null);
  await expect(changePublication("somebody",film)).rejects.toMatchObject({code:"PUBLICATION_UNAVAILABLE"});
  expect(db.publishedFilm.createMany).toHaveBeenCalledTimes(1);
});
test("withdrawals work when the feature is closed and stale approval cannot override them",async()=>{
  mocks.access.mockResolvedValue({animation:false});
  await expect(changePublication("author",film)).rejects.toMatchObject({status:409});
  await changePublication("author",{id:"item",runId:"run1",action:"withdraw",updatedAt:version});
  expect(db.publishedFilm.updateMany.mock.calls[0][0]).toMatchObject({where:{ownerId:"author",runId:"run1"},data:{status:"withdrawn",poster:null}});
  db.publishedFilm.updateMany.mockResolvedValueOnce({count:0});
  await expect(moderateFilm(db,{id:"item",updatedAt:version,action:"publish"},Buffer.from("picture"))).rejects.toMatchObject({status:409});
  expect(db.publishedFilm.updateMany.mock.calls[1][0].where).toMatchObject({status:"pending",updatedAt:new Date(version),video:{expiresAt:{gt:expect.any(Date)}}});
  expect(await publicFilms("zh")).toEqual([]);
  expect(await publishedMedia("item",false)).toBeNull();
  expect(db.publishedFilm.findFirst).not.toHaveBeenCalled();
});
test("export cleanup ignores public films and retries a storage failure before marking a file expired",async()=>{
  const job={id:"mp4",attempt:1,run:{userId:"u"}};
  db.videoOperation.findFirst.mockResolvedValueOnce(null).mockResolvedValue(job);
  await expireOne();
  expect(mocks.remove).not.toHaveBeenCalled();
  expect(db.videoOperation.findFirst.mock.calls[0][0].where).toMatchObject({
    expiresAt:{lt:expect.any(Date)},status:"succeeded",saved:true,stage:"export",
    OR:[{publication:null},{publication:{is:{status:{not:"published"}}}}],
  });
  mocks.remove.mockRejectedValueOnce(new Error("STORAGE_OFFLINE"));
  await expect(expireOne()).rejects.toThrow("STORAGE_OFFLINE");
  expect(db.videoOperation.updateMany).not.toHaveBeenCalled();
  await expireOne();
  expect(mocks.remove).toHaveBeenCalledWith("u/mp4/1");
  expect(db.videoOperation.updateMany).toHaveBeenCalledWith({where:{id:"mp4",status:"succeeded"},data:{status:"expired",saved:false}});
});
test("expired pending files can be withdrawn without advertising a stale export",async()=>{
  const pending={id:"film",locale:"zh",status:"pending",updatedAt:new Date(),video:{saved:false,expiresAt:new Date(0)}};
  db.publishedFilm.findFirst.mockResolvedValueOnce(pending).mockResolvedValueOnce({...pending,status:"published"});
  const result=await publicationStatus("u","r");
  expect(result).toMatchObject({current:{expired:true},exportId:null});
  expect(result.current).not.toHaveProperty("video");
  expect((await publicationStatus("u","r")).current.expired).toBe(false);
  expect(db.videoOperation.findFirst).not.toHaveBeenCalled();
});
const request=(data)=>new Request("https://local.test/api/admin/seo?tab=guides",data?{
  method:"PATCH",body:JSON.stringify(data),headers:{"content-type":"application/json","idempotency-key":"operation-key-1234"},
}:{});
const review={action:"publish",id:"film",reason:"管理员审核通过",updatedAt:version};
test.each([401,403])("SEO reads, moderation and draft writes require an administrator (%s)",async status=>{
  mocks.admin.mockResolvedValue({response:new Response(null,{status})});
  expect((await adminRead(request())).status).toBe(status);
  expect((await adminWrite(request(review))).status).toBe(status);
  expect(db.seoGuide.findMany).not.toHaveBeenCalled();
  expect(mocks.audit).not.toHaveBeenCalled();
});
test("draft cover picker omits prompts and rejects images outside the public library",async()=>{
  const response=await adminRead(request());
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect((await response.json()).covers).toEqual([{id:"cover",title:"海浪"}]);
  const guide={locale:"zh",slug:"story",title:"海浪绘制",summary:"海浪绘制的完整步骤和演示",body:"示例内容".repeat(18),
    tool:"/features/ai-poster",cover:"private",publishAt:null};
  const save=()=>adminWrite(request({action:"guide",guide,reason:"保存草稿"}));
  expect((await (await save()).json()).code).toBe("INVALID_COVER");
  expect(mocks.audit).not.toHaveBeenCalled();
  guide.cover="cover";
  expect((await save()).ok).toBe(true);
  expect(db.seoGuide.create).toHaveBeenCalledWith({data:guide});
});
test("review requires a valid thumbnail, audits the action and clears the public image on removal",async()=>{
  const publish=poster=>adminWrite(request({...review,poster}));
  const jpeg="data:image/jpeg;base64,YWJj";
  expect((await (await publish()).json()).code).toBe("INVALID_POSTER");
  const obj={metadata:vi.fn().mockResolvedValueOnce({format:"png",width:300,height:200}).mockResolvedValue({format:"jpeg",width:300,height:200}),
    resize:vi.fn().mockReturnThis(),jpeg:vi.fn().mockReturnThis(),toBuffer:async()=>Buffer.from("normalized")};
  mocks.image.mockReturnValue(obj);
  expect((await (await publish(jpeg)).json()).code).toBe("INVALID_POSTER");
  expect(mocks.audit).not.toHaveBeenCalled();
  expect((await publish(jpeg)).ok).toBe(true);
  expect(mocks.audit.mock.calls[0].slice(0,3)).toEqual(["reviewer","operation-key-1234","SEO_PUBLISH"]);
  expect(db.publishedFilm.updateMany.mock.calls[0][0].data.poster).toEqual(Buffer.from("normalized"));
  expect((await adminWrite(request({...review,action:"remove"}))).ok).toBe(true);
  expect(db.publishedFilm.updateMany.mock.calls[1][0]).toMatchObject({where:{status:"published"},data:{poster:null,publishedAt:null}});
});
test("public lists have bounded pages, real canonicals and no indexable empty gallery",async()=>{
  const page=(name,n)=>searchListing(name,{params:Promise.resolve({locale:"zh"}),searchParams:Promise.resolve({page:n})});
  expect((await page("watch","1")).meta.robots.index).toBe(false);
  db.publishedFilm.findMany.mockResolvedValueOnce(Array.from({length:25},(_,id)=>({id})));
  const result=await page("watch","2");
  expect(result.rows).toHaveLength(24);
  expect(result.more).toBe(true);
  expect(result.meta.alternates).toEqual({canonical:"https://letaidraw.cn/zh/watch?page=2"});
  expect(db.publishedFilm.findMany.mock.calls[1][0]).toMatchObject({skip:24,take:25});
  await page("guides","1");
  expect(db.seoGuide.findMany.mock.calls[0][0]).toMatchObject({skip:0,take:21});
  db.seoGuide.findMany.mockResolvedValue([{slug:"post"}]);
  await page("guides","2");
  expect(db.seoGuide.findMany.mock.calls[1][0]).toMatchObject({skip:20,take:25});
  for (const n of ["10","00","1.1","-1","10000",["1","2"]]) await expect(page("watch",n)).rejects.toThrow("NOT_FOUND");
});
test("the public video sitemap escapes text and contains no private fields or duplicate language entries",async()=>{
  db.publishedFilm.findMany.mockResolvedValueOnce([{id:"film1",locale:"en",title:"Day & Night",summary:"<story>",publishedAt:new Date(),ownerId:"private"}]);
  const body=await (await sitemap()).text();
  expect(body).toContain("Day &amp; Night");
  expect(body).toContain("&lt;story&gt;");
  expect(body).toContain("/en/watch/film1");
  expect(body).not.toContain("/zh/watch/film1");
  expect(body).not.toMatch(/private|share#|review\.mp4/);
  expect(body).toContain("/api/public-films/film1/film.mp4");
  expect(db.publishedFilm.findMany.mock.calls[0][0].where).toMatchObject({status:"published",video:{saved:true},owner:{status:"active"}});
});
test("private review and revoked media cannot stream, legitimate requests support byte ranges",async()=>{
  const play=(part,range="bytes=2-4")=>stream(new Request("https://local.test",{headers:{range}}),{params:Promise.resolve({id:"p",part})});
  mocks.admin.mockResolvedValue({response:new Response(null,{status:403})});
  expect((await play("review.mp4")).status).toBe(404);
  expect((await play("film.mp4")).status).toBe(404);
  db.publishedFilm.findFirst.mockResolvedValue({...media,ownerId:"wrong"});
  expect((await play("film.mp4")).status).toBe(404);
  expect(mocks.stream).not.toHaveBeenCalled();
  db.publishedFilm.findFirst.mockResolvedValue(media);
  mocks.stream.mockResolvedValue(new Uint8Array([1,2,3]));
  const result=await play("film.mp4");
  expect(result.status).toBe(206);
  expect(result.headers.get("Content-Range")).toBe("bytes 2-4/10");
  expect(result.headers.get("Cache-Control")).toContain("no-store");
  expect(mocks.stream).toHaveBeenCalledWith("u/e/1","bytes=2-4",expect.anything());
  expect((await play("film.mp4","bytes=50-60")).status).toBe(416);
});
test("draft, reserved and scheduled guides never bypass the publication filter",async()=>{
  const guide={title:"示例标题",summary:"足够长的一段教程摘要内容",body:"内容".repeat(40),tool:"/tools/word-to-video",publishAt:null,cover:null,slug:"post",locale:"zh"};
  expect(guideSchema.safeParse({...guide,slug:"article-to-script"}).success).toBe(false);
  expect(guideSchema.safeParse({...guide,tool:"https://untrusted.test"}).success).toBe(false);
  await saveGuide(db,guideSchema.parse(guide));
  expect(db.seoGuide.create.mock.calls[0][0].data.publishAt).toBeNull();
  db.seoGuide.updateMany.mockResolvedValue({count:0});
  await expect(saveGuide(db,{...guide,id:"id",updatedAt:version})).rejects.toMatchObject({code:"GUIDE_CHANGED"});
  mocks.access.mockResolvedValue({animation:false});
  await listedGuides("zh");
  expect(db.seoGuide.findMany.mock.calls[0][0].where).toMatchObject({locale:"zh",publishAt:{lte:expect.any(Date)},tool:{startsWith:"/features/"}});
});
test("attribution keeps only a recognized source and public path, with no query strings",()=>{
  expect(searchArrival("https://www.google.com/search?q=private","/zh/tools/word-to-video","?foo=secret")).toEqual({source:"Google",landing:"/zh/tools/word-to-video"});
  for (const path of ["/zh/share","/zh/admin","/zh/animation/run","/en/login","/zh/tools/a?pwd=1"])
    expect(searchArrival("https://www.baidu.com/",path,"")).toBeNull();
  expect(searchArrival("https://example.bing.com/","/zh","")).toBeNull();
  expect(searchArrival("https://www.bing.com/","/zh","?msclkid=foo")).toBeNull();
});
test("search signups use the signed-in account and skip both returning users and duplicate registrations",async()=>{
  const send=()=>signup(new Request("https://local.test/api/search-arrival",{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({source:"Google",landing:"/zh",at:Date.now()-1000,signup:true})}));
  db.user.findUnique.mockResolvedValueOnce({createdAt:new Date(0)}).mockResolvedValue({createdAt:new Date()});
  expect((await send()).status).toBe(204);
  expect(db.searchSignup.createMany).not.toHaveBeenCalled();
  await send();
  expect(db.searchSignup.createMany.mock.calls[0][0]).toMatchObject({data:[{userId:"user",source:"Google"}],skipDuplicates:true});
});
test("reports merge source cohorts, retain currency and read localized CSV without uploading",async()=>{
  const key={source:"Google",landing:"/zh"};
  db.searchArrival.groupBy.mockResolvedValue([{...key,_sum:{visits:9}}]);
  db.$queryRaw.mockResolvedValueOnce([{...key,registered:3,paid:1}]).mockResolvedValueOnce([{currency:"cny",minor:"800"}]);
  expect(await searchReport()).toMatchObject({rows:[{...key,visits:9,registered:3,paid:1}],revenue:[{currency:"cny",minor:"800"}]});
  for (const [query] of db.$queryRaw.mock.calls) {
    expect(query.join("")).toContain("'partially_refunded'");
    expect(query.join("")).toContain('o."amountMinor">o."refundedMinor"');
  }
  expect(parseSearchTable('Top queries,Clicks,Impressions,Position\n"how, why",24,"1,250",5.2')[0]).toEqual({label:"how, why",clicks:24,views:1250,position:5.2});
  expect(parseSearchTable("热门查询,点击次数,展示次数,排名\n文章,6,92,8")[0].clicks).toBe(6);
  expect(()=>parseSearchTable("invalid\n123")).toThrow();
});
