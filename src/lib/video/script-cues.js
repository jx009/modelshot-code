import {readingTime} from "./film-pacing.js";
import {divide,spokenSeconds} from "./manuscript.js";

const sum=list=>list.reduce((total,value)=>total+value,0);
const weightOf=cue=>cue.start===null?1:Math.max(.5,cue.end-cue.start);

// A storyboard can describe only part of the film. Time before the first cue
// or after the last one is open, so its narration gets no borrowed picture.
export function wholeFilm({cues,timed,stated}) {
  const first=cues[0],last=cues.at(-1);
  return [...(timed && first.start>3?[{id:0,start:0,end:first.start}]:[]),...cues,
    ...(timed && stated>last.end*1.2+3?[{id:0,start:last.end,end:stated}]:[])];
}

// Match consecutive paragraphs with cues in order. Equal counts pair up.
// Otherwise compare running length: the author's seconds are only roughly right.
export function alignCues(cues,weights) {
  const n=cues.length,m=weights.length;
  if (n===m) return cues.map(cue=>[cue.id]);
  const lengths=[cues.map(weightOf),weights.map(weight=>Math.max(.1,weight))];
  const [few,many]=n<m?lengths:lengths.reverse();
  const ends=list=>{let at=0;const total=sum(list);return list.map(value=>(at+=value)/total);};
  const target=ends(few),actual=ends(many);
  // Shortest path over the cut points. Every group keeps at least one member.
  let cost=actual.map(at=>Math.abs(at-target[0]));
  const paths=[];
  for (let i=1;i<few.length;i++) {
    const path=[];
    let best=-1;
    const next=actual.map((at,j)=>{
      if (j<i) return Infinity;
      if (best<0 || cost[j-1]<cost[best]) best=j-1;
      path[j]=best;
      return cost[best]+Math.abs(at-target[i]);
    });
    paths.push(path);
    cost=next;
  }
  const groups=[];
  for (let i=few.length-1,end=many.length-1;i>=0;i--) {
    const start=i?paths[i-1][end]+1:0;
    groups.unshift({start,end});
    end=start-1;
  }
  return n<m ? weights.map((_,k)=>[cues[groups.findIndex(group=>k<=group.end)].id])
    : groups.map(({start,end})=>cues.slice(start,end+1).map(cue=>cue.id));
}

// The planner names the first cue that each idea plays under. Fill the ones it
// skipped, so that every picture is used and stays in the author's order.
export function beatCues(beats,cues) {
  const ids=cues.map(cue=>cue.id).filter(Boolean),last=ids.at(-1);
  const given=beats.map(beat=>ids.includes(beat?.cue)?beat.cue:0),known=given.filter(Boolean);
  if (!known.length || known.some((id,i)=>i && id<known[i-1])) return undefined;
  const first=given.indexOf(known[0]),end=given.lastIndexOf(known.at(-1));
  const from=[];
  given.forEach((id,i)=>{
    const prior=from[i-1] || 0,next=given.slice(i+1).find(Boolean) ?? last+1;
    from[i]=id || (prior+1<next?prior+1:Math.max(1,prior));
  });
  return given.map((_,i)=>{
    // Before or after a partial storyboard the picture is left open.
    if (i<first && !cues[0].id || i>end && !cues.at(-1).id) return [0];
    const to=Math.max(from[i],(from[i+1] ?? last+1)-1);
    return ids.filter(id=>id>=(i?from[i]:1) && id<=to);
  });
}

// Spread some pictures over one passage. Change them between the author's
// paragraphs, or between sentences where there are more pictures than that.
function spreadCues(text,from,to,cues) {
  const copy=text.slice(from,to);
  const cut=marks=>{
    const ends=[...copy.matchAll(marks)].map(match=>match.index+match[0].length).filter(end=>copy.slice(end).trim());
    return [0,...ends].map((start,i)=>({start,end:ends[i] ?? copy.length})).filter(row=>copy.slice(row.start,row.end).trim());
  };
  let rows=cut(/(?:\r?\n\s*)+/gu);
  if (rows.length<cues.length) rows=cut(/(?:[。！？!?；;]+[”’」』"')）]*|\.(?=\s)|\n)\s*/gu);
  const links=alignCues(cues,rows.map(row=>readingTime(copy.slice(row.start,row.end)))),regions=[];
  rows.forEach((row,i)=>{
    const prior=regions.at(-1);
    if (prior && links[i].length===1 && prior.cues.join()===links[i].join()) prior.to=from+row.end;
    else regions.push({from:regions.length?from+row.start:from,to:from+row.end,cues:links[i]});
  });
  return regions;
}
// Cut an unchanged manuscript where the picture changes, at the planner's
// starting points if it gave usable ones. The words stay byte-for-byte.
export function cueParts(text,cues,{starts={},limit=400,capacity=Infinity}={}) {
  let known=cues.flatMap(({id})=>Number.isInteger(starts[id])?[{at:starts[id],id}]:[]);
  if (known.some((item,i)=>item.at>=text.length || i && item.at<=known[i-1].at)) known=[];
  const regions=known.length?known.flatMap((item,i)=>spreadCues(text,i?item.at:0,known[i+1]?.at ?? text.length,
    cues.filter(cue=>(!i || cue.id>=item.id) && cue.id<(known[i+1]?.id ?? Infinity)))):spreadCues(text,0,text.length,cues);
  const parts=[],links=[];
  for (const {from,to,cues:ids} of regions) {
    const copy=text.slice(from,to);
    // One picture is one shot. Only a long passage needs several.
    const rows=copy.length<=limit && readingTime(copy)<=24?[{start:0,end:copy.length}]:divide(copy,14,true,limit);
    if (!copy.trim() || !rows.length) return null;
    for (const row of rows) {
      const start=from+row.start,end=from+row.end;
      parts.push({start,end,duration:spokenSeconds(text.slice(start,end))});
      links.push(ids);
    }
  }
  return parts.length>capacity?null:{parts,links};
}

const clipped=(text,max)=>{
  if (text.length<=max) return text;
  const cut=text.slice(0,max).replace(/[\uD800-\uDBFF]$/u,"");
  return cut.slice(0,Math.max(max*.6,...["。","；","，","\n"," "].map(mark=>cut.lastIndexOf(mark)+1))).trim();
};
// Shots that share a group of cues divide it between them.
export function shareCues(cues,links) {
  const spread=links.slice();
  for (let i=0;i<links.length;i++) {
    let end=i;
    while (links[end+1] && links[i].length>1 && links[end+1].join()===links[i].join()) end++;
    if (end>i) spread.splice(i,end-i+1,...alignCues(cues.filter(cue=>links[i].includes(cue.id)),Array(end-i+1).fill(1)));
    i=end;
  }
  return spread;
}
// The author's picture for every shot. One note can span several shots, and
// one shot can carry several notes when its line covers them.
export function pictureNotes(cues,links) {
  return links.map((ids,i)=>{
    const notes=cues.filter(cue=>ids.includes(cue.id) && cue.picture);
    if (!notes.length) return null;
    const same=links.flatMap((row,k)=>row[0]===ids[0]?[k]:[]);
    return {picture:clipped(notes.map(cue=>cue.picture).join("\n"),500),
      cue:{ids,...(same.length>1?{part:same.indexOf(i)+1,of:same.length}:{})}};
  });
}

// The author can split or rejoin shots before approval. Neighbours that still
// share one note show consecutive parts of it, a lone shot shows all of it.
export function splitNotes(rows) {
  for (let i=0,end;i<rows.length;i=end) {
    const {storyCue,description}=rows[i];
    end=i+1;
    if (!storyCue) continue;
    while (rows[end]?.description===description) end++;
    const {ids}=storyCue,of=end-i;
    for (let k=i;k<end;k++) {
      rows[k].storyCue=of>1?{ids,part:k-i+1,of}:{ids};
      if (of>1) delete rows[k].authorVisual;
      else rows[k].authorVisual=true;
    }
  }
}

// Without a generated voice nothing else sets the pace. Follow the author's
// plan, leave time to read, and scale it to a fixed length if there is one.
export function plannedTimes(cues,links,reading,total) {
  if (cues[0].start===null || links.some(ids=>!cues.some(cue=>ids.includes(cue.id)))) return undefined;
  const seconds=links.map((ids,i)=>Math.max(1,reading[i],sum(cues.filter(cue=>ids.includes(cue.id))
    .map(cue=>weightOf(cue)/links.filter(row=>row.includes(cue.id)).length))));
  const scale=total?total/sum(seconds):1;
  let end=0,at=0;
  const times=seconds.map(value=>{
    const start=end;
    at+=value*scale;
    end=Math.round(at*1000)/1000;
    return Math.round((end-start)*1000)/1000;
  });
  return times.every(value=>value>=.5)?times:undefined;
}
