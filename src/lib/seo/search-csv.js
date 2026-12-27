// Parse a single exported query/page table on the administrator's device.
// The source file and queries never go to the server.
function cells(line,separator) {
  const row=[];
  let value="",quoted=false;
  for(let n=0;n<line.length;n++){
    const c=line[n];
    if(c==='"'){
      if(quoted && line[n+1]==='"'){value+=c;n++;}
      else quoted=!quoted;
    }else if(c===separator && !quoted){row.push(value.trim());value="";}
    else value+=c;
  }
  if(quoted) throw new Error("CSV");
  return [...row,value.trim()];
}
export function parseSearchTable(text) {
  const [first,...lines]=text.trim().split(/\r?\n/);
  const separator=first.includes("\t")?"\t":first.includes(";")?";":",";
  const columns=cells(first,separator).map(heading=>heading.toLowerCase());
  const column=pattern=>columns.findIndex(heading=>pattern.test(heading));
  const name=column(/query|queries|keyword|page|查询|网页|页面|关键词|搜索词|网址/);
  const views=column(/impressions|展示|曝光|展现/), clicks=column(/clicks|点击次数|点击量|点击数$/);
  const position=column(/position|排名/);
  if(name<0||views<0||clicks<0) throw new Error("CSV");
  const entries=lines.filter(line=>line.trim()).map(line=>{
    const row=cells(line,separator);
    const viewsCount=Number(row[views]?.replaceAll(",","")),clickCount=Number(row[clicks]?.replaceAll(",",""));
    if(!row[name] || !row[views] || !row[clicks] || !Number.isSafeInteger(viewsCount) ||
      !Number.isSafeInteger(clickCount) || viewsCount<0 || clickCount<0) throw new Error("CSV");
    const rank=Number(row[position]);
    return {label:row[name],views:viewsCount,clicks:clickCount,position:Number.isFinite(rank)&&rank>0?rank:null};
  });
  return entries.sort((a,b)=>b.clicks-a.clicks||b.views-a.views);
}
