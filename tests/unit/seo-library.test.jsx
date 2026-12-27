// @vitest-environment jsdom
import {renderToString} from "react-dom/server";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,expect,test,vi} from "vitest";
import {animationStyles} from "@/lib/video/animation-styles";
import {styleGroups} from "@/lib/video/style-catalog";
import {videoTools} from "@/lib/seo/video-tools";
import {Directory,findPage,LibraryDetail,libraryMeta} from "@/components/seo/Library";
import {VideoDraftProvider,useVideoDrafts} from "@/components/video/VideoDrafts";
import StartVideo from "@/components/seo/StartVideo";
import {discoveryLinks,LibraryLinks,PublicCatalogProvider} from "@/components/seo/SearchLinks";
import {generateMetadata as homeMeta} from "@/app/[locale]/(creative)/page";
import {generateMetadata as videoMeta} from "@/app/[locale]/(creative)/video/page";
import FilmPage,{generateMetadata as filmMeta} from "@/app/[locale]/(creative)/watch/[id]/page";
import GuidePage,{generateMetadata as guideMeta} from "@/app/[locale]/(creative)/guides/[slug]/page";
import {publishedStyles,searchCatalog} from "@/lib/server/search-catalog";
import sitemap from "@/app/sitemap";
import {guideDefaults} from "@/lib/seo/guides";

const local=vi.hoisted(()=>({push:vi.fn(),read:vi.fn(),flags:vi.fn(),film:vi.fn(),guide:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{modelProvider:{findMany:local.read},publishedFilm:{findFirst:local.film},seoGuide:{findFirst:local.guide}}}));
vi.mock("next/server",()=>({connection:vi.fn()}));
vi.mock("next/navigation",()=>({notFound:()=>{throw new Error("NOT_FOUND");}}));
vi.mock("@/components/discover/InspirationImage",()=>({default:()=>null}));
vi.mock("@/lib/creation/access",()=>({getCreationAccessConfig:local.flags}));
vi.mock("@/lib/server/inspiration-cache",()=>({deliveredPublicGallery:async()=>({items:[]})}));
vi.mock("@/components/ui/NavigationLink",()=>({default:({href,children})=><a href={href}>{children}</a>}));
vi.mock("@/components/video/VideoEntry",()=>({default:()=>null}));
vi.mock("@/components/discover/GalleryPreview",()=>({default:()=>null}));
vi.mock("@/hooks/useNavigationRouter",()=>({useNavigationRouter:()=>({push:local.push})}));
const config={studioCapability:"animation",scope:"public",apiKeyEnc:"not-a-real-key",baseURL:"test",model:"test",
  animationMinBalance:0,animationPricing:{inputTokensPer1M:1,cachedInputTokensPer1M:0,outputTokensPer1M:2},animationMaxOutputTokens:4000};
const catalog={animation:true,styles:animationStyles,groups:styleGroups};
beforeEach(()=>{
  local.flags.mockResolvedValue({workspace:true,runs:true,animation:true});
  local.read.mockResolvedValue([{config:JSON.stringify(config)}]);
});
afterEach(()=>{cleanup();vi.clearAllMocks();});
test("the sitemap links only enabled channels and matches resolvable localized catalog pages",async()=>{
  const {styles,groups}=await searchCatalog();
  expect(styles).toHaveLength(54);
  expect(groups).toHaveLength(9);
  expect(videoTools).toHaveLength(16);
  expect(JSON.stringify(styles)).not.toContain(config.apiKeyEnc);
  const urls=(await sitemap()).map(row=>row.url);
  expect(new Set(urls).size).toBe(urls.length);
  for(const locale of ["zh","en"]) {
    const titles=new Set();
    for(const [section,slugs] of [["templates",[...styles,...groups].map(item=>item.id)],["tools",videoTools.map(item=>item.slug)]]) {
      for (const slug of slugs) {
        const page=findPage(catalog,section,slug,locale);
        const info=libraryMeta(page,locale);
        titles.add(info.title);
        expect(info.alternates.canonical).toBe("https://letaidraw.cn/"+locale+"/"+section+"/"+slug);
        expect(urls).toContain(info.alternates.canonical);
        expect(page.description).toBeTruthy();
        if(!page.group) expect(page.item).toBeTruthy();
      }
    }
    expect(titles.size).toBe(79);
    expect(guideDefaults(locale,true)).toHaveLength(4);
  }
});
test.each([{videoAdminOnly:true},{workspace:false},{runs:false}])("restricted entry removes video marketing and routes without fetching channel data %j",async restriction=>{
  local.flags.mockResolvedValue({workspace:true,runs:true,animation:true,...restriction});
  const hidden=await searchCatalog();
  expect(hidden.animation).toBe(false);
  expect(local.read).not.toHaveBeenCalled();
  expect((await sitemap()).some(item=>/\/(?:templates|tools\/|video)/.test(item.url))).toBe(false);
  expect(findPage(hidden,"tools","text-to-video","zh")).toBeNull();
  expect(discoveryLinks(true,hidden)).toHaveLength(4);
  expect(guideDefaults("en",false)).toHaveLength(2);
});
test("the homepage, video metadata and a retained footer respect changes to the public access flag",async()=>{
  const props={params:Promise.resolve({locale:"zh"})};
  expect((await homeMeta(props)).title).toContain("视频");
  expect((await videoMeta(props)).alternates.canonical).toContain("/zh/video");
  local.flags.mockResolvedValue({workspace:true,runs:true,animation:true,videoAdminOnly:true});
  expect((await homeMeta(props)).description).not.toContain("视频");
  expect((await videoMeta(props)).robots.index).toBe(false);
  const footer=restricted=><PublicCatalogProvider value={{templates:true,animation:true}}><LibraryLinks zh restricted={restricted}/></PublicCatalogProvider>;
  const {rerender}=render(footer(false));
  expect(screen.getByText("视频模板")).toBeTruthy();
  rerender(footer(true));
  expect(screen.queryByText("视频广场")).toBeNull();
  expect(screen.queryByText("视频模板")).toBeNull();
  expect(screen.getByText("创作教程")).toBeTruthy();
});
test("only valid public artwork reaches the catalog even with malformed unrelated providers",()=>{
  const style=animationStyles[0];
  const entries=publishedStyles([{config:"invalid"},{config:JSON.stringify({...config,animationStyles:[
    {...style,paper:"url(remote)"},null,animationStyles[1]]})}]);
  expect(entries.map(row=>row.id)).toEqual([animationStyles[1].id]);
  expect(entries[0]).not.toHaveProperty("brief");
});
test("a published video has a crawlable player and only its own language, and disappears after withdrawal",async()=>{
  const props={params:Promise.resolve({locale:"zh",id:"public1"})};
  local.film.mockResolvedValue({id:"public1",title:"城市的夜晚",summary:"夜间公共交通",publishedAt:new Date(),
    transcript:"公开逐字稿</script><script>example",tool:"map-video"});
  const meta=await filmMeta(props);
  expect(meta.alternates).toEqual({canonical:"https://letaidraw.cn/zh/watch/public1"});
  expect(meta.openGraph.videos[0].url).toContain("/api/public-films/public1/film.mp4");
  const html=renderToString(await FilmPage(props));
  expect(html).toContain('poster="/api/public-films/public1/cover.jpg"');
  expect(html).toContain("VideoObject");
  expect(html).toContain("公开逐字稿");
  expect(html).not.toMatch(/<script>example|review\.mp4|share#/);
  expect(local.film.mock.calls[0][0].where).toMatchObject({status:"published",locale:"zh",owner:{status:"active"}});
  local.film.mockResolvedValue(null);
  await expect(FilmPage(props)).rejects.toThrow("NOT_FOUND");
});
test("editable articles render headings as text, and translated built-ins have matching language links",async()=>{
  const props=slug=>({params:Promise.resolve({locale:"zh",slug})});
  const now=new Date("2026-12-12T16:00:00Z");
  local.guide.mockResolvedValue({title:"版式练习",summary:"先核对文字",body:"## 画面构图\n下一行\n\n<img src=hidden>",publishAt:now,
    updatedAt:now,tool:"/features/ai-poster"});
  const html=renderToString(await GuidePage(props("poster-tips")));
  expect(html).toContain("<h2>画面构图</h2>");
  expect(html).toContain("datePublished");
  expect(html).not.toContain("<img src=hidden>");
  expect((await guideMeta(props("poster-tips"))).alternates.languages).toBeUndefined();
  expect((await guideMeta(props("lesson-slides"))).alternates.languages.en).toContain("/en/guides/lesson-slides");
});
test("customized and disabled styles do not silently reappear",()=>{
  const styles=publishedStyles([{config:JSON.stringify({...config,scope:"private"})},
    {config:JSON.stringify({...config,animationStyles:[animationStyles[0]]})}]);
  expect(styles.map(item=>item.id)).toEqual([animationStyles[0].id]);
  expect(findPage({...catalog,styles},"templates","toString","en")).toBeNull();
  expect(findPage({...catalog,styles},"templates","dynasty","zh")).toBeNull();
});
function Scope({children}) {
  return <VideoDraftProvider userId={null}>{children}</VideoDraftProvider>;
}
function State() {
  const drafts=useVideoDrafts();
  return <><button onClick={()=>drafts.edit("html",{prompt:"original"})}>seed</button><output>{JSON.stringify(drafts.draft("html"))}</output></>;
}
const draft=()=>JSON.parse(screen.getByRole("status").textContent);
test("server output links each category, displays original artwork and includes a real input",()=>{
  const html=renderToString(<Directory section="templates" catalog={catalog} locale="zh"/>);
  for(const item of styleGroups) expect(html).toContain('href="/templates/'+item.id+'"');
  const page=findPage(catalog,"tools","article-to-video","zh");
  const form=renderToString(<Scope><LibraryDetail page={page} locale="zh" catalog={catalog}/></Scope>);
  expect(form).toContain("<textarea");
  expect(form).toContain("文章转视频");
  expect(form).toContain("<svg");
  expect(form).toContain("application/ld+json");
  expect(form).toContain('href="/templates/editorial"');
});
test("a template preserves draft text and does not request generation",()=>{
  render(<Scope><State/><StartVideo zh styleId="dynasty"/></Scope>);
  fireEvent.click(screen.getByText("seed"));
  fireEvent.click(screen.getByText("使用该风格"));
  expect(draft()).toMatchObject({prompt:"original",style:"dynasty"});
  expect(local.push).toHaveBeenCalledWith("/video?mode=html");
});
test.each([["exact","exact"],["summary","guided"],["expand","guided"]])("transfers %s text only after explicit draft replacement", (writing,mode)=>{
  render(<Scope><State/><StartVideo zh sample="sample" writing={writing} styleId="ink"/></Scope>);
  fireEvent.click(screen.getByText("seed"));
  fireEvent.change(screen.getByRole("textbox"),{target:{value:"保留这句话。"}});
  fireEvent.click(screen.getByText("进入工作台"));
  expect(local.push).not.toHaveBeenCalled();
  expect(draft().prompt).toBe("original");
  fireEvent.click(screen.getByText("替换草稿"));
  expect(draft()).toMatchObject({prompt:"",writing,style:"ink",manuscript:{mode,text:"保留这句话。"}});
  expect(local.push).toHaveBeenCalledWith("/video?mode=html");
});
