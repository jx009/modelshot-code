import { Directory } from "@/components/seo/Library";
import { searchCatalog } from "@/lib/server/search-catalog";
import { searchListing } from "@/lib/server/search-listing";
import { filmMedia } from "@/lib/server/published-films";
import Link from "@/components/ui/NavigationLink";
import s from "@/components/seo/library.module.css";

export async function generateMetadata(props) {
  return (await searchListing("watch",props)).meta;
}
export default async function Page(props) {
  const {locale,page,more,rows}=await searchListing("watch",props);
  const catalog=await searchCatalog();
  const entries=rows.map(row=>({
    href:"/watch/"+row.id,title:row.title,description:row.summary,image:filmMedia(row.id,"cover.jpg"),
  }));
  return <Directory section="watch" catalog={catalog} entries={entries} locale={locale} page={page} more={more}>
    {!entries.length && <div className={s.notes}>
      <h2>{locale==="zh"?"发布第一条作品":"Publish your first film"}</h2>
      <div><p>{locale==="zh"?"广场还没有公开作品。完成视频并导出 MP4 后，在工作台打开「分享」，选择「投稿到视频广场」。审核通过后，作品会出现在这里。":"No films have been published here yet. Export your film to MP4 and choose Submit to gallery in the Share dialog. It will appear here after review."}</p>
        <Link href="/tools">{locale==="zh"?"选择制作工具":"Choose a tool"}</Link>
      </div>
    </div>}
  </Directory>;
}
