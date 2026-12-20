import {narrationFits} from "./animation-director.js";
import {spokenSeconds} from "./manuscript.js";
import {chapterTimes} from "./film-pacing.js";
import {cutScript,joinScript,millis,moveShot,planSeconds,MAX_FILM_SECONDS,MIN_SHOT_SECONDS,TIMELINE_SLOTS} from "./shot-plan.js";

export function scriptIssues(rows) {
  const seen=new Map(),issues=[];
  for (const [i,row] of rows.entries()) {
    const line=row.narration?.trim();
    if (!line) continue;
    const key=line.toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
    const repeated=seen.get(key);
    if (key.length>=8 && repeated!=null) issues.push({index:i,type:"repeat",other:repeated});
    else if (!narrationFits(line,row.duration)) issues.push({index:i,type:"dense"});
    else if (line.split(/[。！？!?；;.]|\n/u).some(sentence=>spokenSeconds(sentence)>12)) issues.push({index:i,type:"long"});
    else if (i===0 && /^(大家好|欢迎|今天我们|hello everyone|welcome)/iu.test(line) && spokenSeconds(line)>8) issues.push({index:i,type:"opening"});
    seen.set(key,i);
  }
  return issues;
}

export function flexibleLine(row,auto,originals) {
  const proposal=originals?.get(row.shotId);
  const manual=proposal && row.duration!==proposal.duration && row.duration!==spokenSeconds(row.narration);
  return !!auto && !manual;
}

export function changeLine(row,narration,auto,originals) {
  if (narration===row.narration) return row;
  const duration=flexibleLine(row,auto,originals) && narration.trim()?spokenSeconds(narration):row.duration;
  return {...row,narration,sources:[],duration};
}

function newParagraph(shotId,text="",label="") {
  const title=Array.from(text.trim()).slice(0,24).join("") || label;
  return {shotId,title,description:title,narration:text,duration:spokenSeconds(text),transition:"cut"};
}

function retime(group,total,automatic) {
  const times=automatic?null:chapterTimes(group,total);
  return group.map((row,i)=>({...row,duration:times?times[i].duration:spokenSeconds(row.narration)}));
}

function validRows(rows) {
  return rows.length && rows.length<=TIMELINE_SLOTS && planSeconds(rows)<=MAX_FILM_SECONDS &&
    rows.every(row=>row.duration>=MIN_SHOT_SECONDS) && new Set(rows.map(row=>row.shotId)).size===rows.length;
}

export function editParagraph(rows,index,action,{id,label,automatic,originals,caret}={}) {
  const row=rows[index],next=rows[index+1];
  if (!row) return null;
  if (action==="up" || action==="down") return moveShot(rows,row.shotId,index+(action==="up"?-1:1));
  const updated=rows.slice();
  const auto=flexibleLine(row,automatic,originals);
  if (action==="delete" && rows.length>1) {
    updated.splice(index,1);
    if (!auto) {
      const at=Math.min(index,updated.length-1);
      updated[at]={...updated[at],duration:millis(updated[at].duration+row.duration)};
    }
  } else if (action==="merge" && next) {
    const merged=joinScript(row,next);
    if (!merged) return null;
    if (auto && flexibleLine(next,automatic,originals)) merged.duration=spokenSeconds(merged.narration);
    updated.splice(index,2,merged);
  } else if (action==="add") {
    updated.splice(index,1,...retime([row,newParagraph(id,"",label)],row.duration,auto));
  } else if (action==="split") {
    const parts=cutScript(row,id);
    const text=row.narration;
    if (editableRange(text,0,caret) && editableRange(text,caret,text.length)) {
      parts[0].narration=text.slice(0,caret).trimEnd();
      parts[1].narration=text.slice(caret).trimStart();
    }
    if (parts.some(p=>!p.narration.trim())) return null;
    updated.splice(index,1,...retime(parts,row.duration,auto));
  } else return null;
  return validRows(updated)?updated:null;
}

export function applySuggestions(rows,changes,auto,originals) {
  const byId=new Map(changes.map(item=>[item.shotId,item]));
  const next=rows.flatMap(row=>{
    const edit=byId.get(row.shotId);
    if (!edit || edit.original!==row.narration) return [row];
    const revised=changeLine(row,edit.updated,auto,originals);
    if (!edit.after?.length) return [revised];
    const group=[revised,...edit.after.map(item=>newParagraph(item.shotId,item.text))];
    return retime(group,row.duration,flexibleLine(row,auto,originals));
  });
  return validRows(next)?next:null;
}

export function editableRange(line,start,end) {
  const boundary=index=>Number.isInteger(index) && index>=0 && index<=line.length &&
    !(index && /[\uD800-\uDBFF]/u.test(line[index-1]));
  return boundary(start) && boundary(end) && start<end && !!line.slice(start,end).trim();
}
