// Independent review only. Read decoded, downsampled luma and PCM. No video
// frames, sound or transcript are saved in the report.
const fps=24,frameSize=64*36,rate=8000;
function difference(frame,other) {
  let delta=0;
  for (let i=0;i<frameSize;i++) delta+=Math.abs(frame[i]-other[i]);
  return delta/frameSize;
}
export function reviewFrames(raw,doc) {
  const count=doc.seconds*fps;
  if (!Number.isInteger(count) || count<fps || count>120*fps || raw.length!==frameSize*count) throw new Error('Unexpected frame count');
  const frame=i=>raw.subarray(i*frameSize,(i+1)*frameSize);
  const black=[],movement=[];
  let last=-2;
  for (let i=0;i<count;i++) {
    const now=frame(i);
    if (now.every(v=>v<=2)) {
      if (last!==i-1) black.push(i/fps);
      last=i;
    }
    movement.push(i?difference(now,frame(i-1)):0);
  }
  const shots=doc.shots.length?doc.shots:[{index:1,start:0,seconds:doc.seconds}];
  const still=shots.filter(s=>{
    const first=Math.ceil((s.start+Math.min(.4,s.seconds/3))*fps);
    const end=Math.min(count,Math.floor((s.start+s.seconds)*fps));
    return end-first>=4 && !movement.slice(first+1,end).some(v=>v>.05);
  }).map(s=>s.index);
  const seam=doc.mode==='svg'?difference(frame(count-1),frame(0)):null;
  const typical=movement.sort((a,b)=>a-b)[Math.floor(count*.95)];
  return {black,still,seam,typical};
}
export function reviewBus(raw,seconds) {
  const samples=Math.floor(raw.length/2);
  if (!Number.isInteger(seconds) || seconds<1 || seconds>120 || Math.abs(samples/rate-seconds)>.1) throw new Error('Incomplete audio bus');
  let peak=0,active=0;
  for (let i=0;i<samples;i++) {
    const volume=Math.abs(raw.readInt16LE(i*2));
    peak=Math.max(peak,volume);
    if (volume>24) active++;
  }
  return {peak,activeSeconds:active/rate};
}
