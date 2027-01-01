// Editor ranges are UTF-16 offsets, independent of voice / shot segmentation.
export function validLocks(text,locks) {
  return locks.every(([from,to],i)=>Number.isInteger(from) && Number.isInteger(to) &&
    from>=(locks[i-1]?.[1] ?? 0) && to>from && to<=text.length && !!text.slice(from,to).trim() &&
    !/[\uD800-\uDFFF]/u.test(text.slice(from,to)));
}

export function hasEditableText(text,locks) {
  let start=0;
  for (const [a,b] of locks) {
    if (text.slice(start,a).trim()) return true;
    start=b;
  }
  return !!text.slice(start).trim();
}

export function mergeLock(locks,from,to) {
  const result=[];
  for (const [a,b] of [...locks,[from,to]].sort((x,y)=>x[0]-y[0])) {
    const last=result.at(-1);
    if (last && a<=last[1]) last[1]=Math.max(last[1],b);
    else result.push([a,b]);
  }
  return result;
}

// Shift untouched locks for typing, pasting, IME and undo. A conflicting edit
// cannot silently remove a lock. A change across several locks is allowed if
// their original phrases can all be located in order inside the edit.
export function moveLocks(before,after,locks) {
  if (!locks.length || before===after) return locks;
  let a=0,b=before.length;
  const delta=after.length-b;
  while (a<b && before[a]===after[a]) a++;
  while (b>a && b+delta>a && before[b-1]===after[b+delta-1]) b--;
  const result=[];
  for (const [from,to] of locks) {
    const phrase=before.slice(from,to);
    const start=to<=a?from:from>=b?from+delta:after.indexOf(phrase,Math.max(result.at(-1)?.[1] || 0,Math.min(a,from)));
    if (start<0 || start<(result.at(-1)?.[1] || 0) || (from<b && to>a && start+phrase.length>Math.max(b,to)+delta)) return null;
    result.push([start,start+phrase.length]);
  }
  return result;
}

// A bounded Myers diff. Long, unrelated rewrites are shown as replacements
// instead of allocating a quadratic edit matrix on every keystroke.
function matches(a,b) {
  let frontier=new Map([[1,0]]);
  const trace=[];
  for (let d=0;d<=Math.min(a.length+b.length,224);d++) {
    trace.push(frontier);
    const next=new Map();
    for (let k=-d;k<=d;k+=2) {
      let x=k===-d || (k!==d && frontier.get(k-1)<frontier.get(k+1))?frontier.get(k+1):frontier.get(k-1)+1;
      let y=x-k;
      while (x<a.length && y<b.length && a[x]===b[y]) { x++;y++; }
      next.set(k,x);
      if (x<a.length || y<b.length) continue;
      const pairs=[];
      for (let i=d;i>=0;i--) {
        const row=trace[i],diag=x-y;
        const prior=diag===-i || (diag!==i && row.get(diag-1)<row.get(diag+1))?diag+1:diag-1;
        const px=row.get(prior),py=px-prior;
        while (x>px && y>py) pairs.push([--x,--y]);
        x=px;y=py;
      }
      return pairs.reverse();
    }
    frontier=next;
  }
  return null;
}

export function changedRanges(before,after) {
  if (before===after) return [[],[]];
  const a=Array.from(before),b=Array.from(after);
  const left=[],right=[];
  function diff(x,y,endA,endB) {
    while (x<endA && y<endB && a[x]===b[y]) { x++;y++; }
    while (x<endA && y<endB && a[endA-1]===b[endB-1]) { endA--;endB--; }
    if (x===endA || y===endB) {
      if (x<endA) left.push([x,endA]);
      if (y<endB) right.push([y,endB]);
      return;
    }
    const pairs=matches(a.slice(x,endA),b.slice(y,endB));
    if (!pairs) {
      // Try a shared passage near the middle before marking everything.
      const other=b.slice(y,endB).join("");
      for (const fraction of [.5,.25,.75]) {
        const mid=x+Math.floor((endA-x)*fraction);
        if (mid+12>endA) continue;
        const hit=other.indexOf(a.slice(mid,mid+12).join(""));
        if (hit<0) continue;
        const pos=y+Array.from(other.slice(0,hit)).length;
        diff(x,y,mid,pos);
        diff(mid+12,pos+12,endA,endB);
        return;
      }
      left.push([x,endA]);right.push([y,endB]);
      return;
    }
    let l=x,r=y;
    for (const [ax,by] of [...pairs,[endA-x,endB-y]]) {
      if (l<x+ax) left.push([l,x+ax]);
      if (r<y+by) right.push([r,y+by]);
      l=x+ax+1;r=y+by+1;
    }
  }
  diff(0,0,a.length,b.length);
  const offsets=(chars,ranges)=>{
    const positions=[0];
    for (const ch of chars) positions.push(positions.at(-1)+ch.length);
    return ranges.map(([start,end])=>[positions[start],positions[end]]);
  };
  return [offsets(a,left),offsets(b,right)];
}
