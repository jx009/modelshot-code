import {narrationFits} from "./animation-director.js";
import {spokenSeconds} from "./manuscript.js";
import {planSeconds,MAX_FILM_SECONDS} from "./shot-plan.js";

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

export function applySuggestions(rows,changes,auto,originals) {
  const byId=new Map(changes.map(item=>[item.shotId,item]));
  const next=rows.map(row=>{
    const edit=byId.get(row.shotId);
    return edit && edit.original===row.narration?changeLine(row,edit.updated,auto,originals):row;
  });
  return planSeconds(next)<=MAX_FILM_SECONDS?next:null;
}

export function editableRange(line,start,end) {
  const boundary=index=>Number.isInteger(index) && index>=0 && index<=line.length &&
    !(index && /[\uD800-\uDBFF]/u.test(line[index-1]));
  return boundary(start) && boundary(end) && start<end && !!line.slice(start,end).trim();
}
