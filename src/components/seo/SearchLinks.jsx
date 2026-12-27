"use client";
import { createContext, useContext } from "react";
import Link from "@/components/ui/NavigationLink";
import { FEATURE_LINKS, featureLink } from "@/lib/seo/feature-links";

const PublicCatalog = createContext({ animation: false, templates: false });
export function PublicCatalogProvider({value,children}) {
  return <PublicCatalog.Provider value={value}>{children}</PublicCatalog.Provider>;
}
export function usePublicCatalog() { return useContext(PublicCatalog); }

export function discoveryLinks(zh, { animation, templates }) {
  const original = FEATURE_LINKS.map(item => featureLink(item,zh?"zh":"en"));
  if (!animation) return original;
  return [
    { href:"/tools/text-to-video", title:zh?"AI 文字转视频":"Text to video", summary:zh?"写一个想法，先看解说稿，再安排画面与配音。":"Turn a brief into narration, scenes and voiceover." },
    { href:"/tools/article-to-video", title:zh?"文章转视频":"Article to video", summary:zh?"上传 PDF、Word 或粘贴正文，提炼重点再制作。":"Adapt the key points of a PDF, Word file or article." },
    { href:"/tools/script-to-video", title:zh?"逐字稿生成视频":"Script to video", summary:zh?"保留原稿的每句话，单独说明画面要求。":"Keep your script intact and direct the visuals separately." },
    templates ? { href:"/templates", title:zh?"视频动画模板":"Animation templates", summary:zh?"预览地图、教学、数据和历史等题材的动画。":"Preview maps, lessons, data stories and timelines." }
      : { href:"/tools/svg-maker", title:zh?"SVG 动画制作":"SVG animation", summary:zh?"用文字描述图形和运动，制作循环动画。":"Describe a graphic and set it in motion." },
    ...original,
  ];
}
export function LibraryLinks({ zh, restricted }) {
  const catalog = usePublicCatalog();
  const { animation, templates } = restricted ? {} : catalog;
  return <>
    <Link href="/tools">{zh?"全部工具":"All tools"}</Link>
    {templates && <Link href="/templates">{zh?"视频模板":"Templates"}</Link>}
    {animation && <Link href="/watch">{zh?"视频广场":"Films"}</Link>}
    <Link href="/guides">{zh?"创作教程":"Guides"}</Link>
  </>;
}
