import {filmTemplates,posterUrl} from "../../video/film-templates.js";

export function defaultListing(item,i) {
  return {id:item.id,version:item.version,posters:null,published:false,approved:false,position:i+1,wall:true,starter:i<6,featured:i<6,
    source:["film-art.js",item.art && `inspiration/generated/${item.art}.webp`,item.icon && `video/fluent/${item.icon}.png`].filter(Boolean).join(" · "),
    author:"来搭绘梦",license:"",attribution:item.icon?"Microsoft Fluent Emoji · MIT · Copyright (c) Microsoft Corporation.":"",updatedAt:null};
}
export async function filmCatalog(db,admin=false) {
  const settings=await db.filmListing.findMany();
  const records=new Map(settings.map(row=>[row.id,row]));
  const rows=filmTemplates.map((item,i)=>{
    const saved=records.get(item.id);
    return saved?.version===item.version ? saved : defaultListing(item,i);
  }).sort((a,b)=>a.position-b.position || a.id.localeCompare(b.id));
  if (admin) return rows;
  return rows.filter(s=>s.published && s.approved && posterUrl(s,true) && posterUrl(s,false)).map(({id,version,wall,starter,featured,attribution,author,license,posters})=>({id,version,wall,starter,featured,attribution,author,license,posters}));
}
