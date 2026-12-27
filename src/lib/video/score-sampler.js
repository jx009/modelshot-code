import {bank} from "./score-bank.js";
import {SCORE_RATE} from "./film-capacity.mjs";

// Each pitch is an attack from a CC0 recording. Decode only the voices in the
// arrangement, in the same way in a browser and in the offline renderer.
export const sampledSound = name => typeof name==="string" && Object.hasOwn(bank,name);
const decoded=new Map();
const values=Float32Array.from({length:256},(_,byte)=>{
  const n=byte<128?byte:byte-256;
  return Math.sign(n)*(256**(Math.abs(n)/127)-1)/255;
});
const position={cello:-.15,strings:.30,flute:-.25,harp:.32,piano:-.12,pizz:-.38,zither:.12,kalimba:.36,electric:-.20};

function player(cue,rate) {
  const {sound,note,gain}=cue;
  const source=bank[sound].reduce((a,b)=>Math.abs(note-a[0])<=Math.abs(note-b[0])?a:b);
  if (!decoded.has(source)) {
    const bytes=atob(source[1]);
    decoded.set(source,Float32Array.from(bytes,c=>values[c.charCodeAt(0)]));
  }
  const pcm=decoded.get(source);
  const step=24000/rate*2**((note-source[0])/12);
  const sustain=["strings","cello","flute"].includes(sound);
  const start=Math.round(cue.start*rate),skip=Math.round((cue.skip || 0)*rate);
  const length=Math.round((cue.original || cue.duration)*rate);
  const end=start+Math.min(length-skip,Math.round(cue.duration*rate));
  const attack=Math.min(length*.28,rate*(sustain ? .105:.003));
  const release=Math.min(length*.48,rate*(sustain ? .45:.23));
  const level=gain*(sustain ? .42:.54);
  const pan=position[sound];
  return {pcm,step,start,skip,end,length,sustain,attack,release,
    left:level*Math.sqrt(1-pan),right:level*Math.sqrt(1+pan)};
}

const sample=(pcm,t)=>{
  const i=Math.floor(t);
  return pcm[i]+(pcm[i+1]-pcm[i])*(t-i);
};

function play(p,from,to,left,right) {
  const {pcm,step,start,skip,end,length,sustain,attack,release}=p;
  // Crossfade two parts of the steady bow/breath, away from attack and tail.
  const loop=24000*.68,blend=24000*.16,wrap=24000*1.36;
  for (let frame=Math.max(start,from);frame<Math.min(end,to);frame++) {
    const i=frame-start+skip;
    let t=i*step;
    if (sustain && t>=wrap) t=wrap-loop+(t-wrap)%loop;
    if (t>=pcm.length-1) break;
    let x=sample(pcm,t);
    if (sustain && t>wrap-blend) {
      const w=(t-wrap+blend)/blend;
      x=x*Math.sqrt(1-w)+sample(pcm,t-loop)*Math.sqrt(w);
    }
    x*=Math.min(1,i/attack,(length-i-1)/release);
    left[frame-from]+=p.left*x;
    right[frame-from]+=p.right*x;
  }
}

// Work in one-second blocks. The complete WAV is the only film-length
// allocation for automatic scores. Delay state spans blocks and scene cuts.
export function writeEnsemble(view,frames,channels,cues,mono,rate=SCORE_RATE) {
  const players=cues.filter(c=>sampledSound(c.sound)).map(cue=>player(cue,rate)).sort((a,b)=>a.start-b.start);
  const left=new Float32Array(rate),right=new Float32Array(rate);
  const roomL=new Float32Array(997),roomR=new Float32Array(1301);
  const write=(offset,x)=>view.setInt16(offset,Math.round(32767*x/(1+Math.abs(x))),true);
  let next=0,active=[],offset=44;
  for (let from=0;from<frames;from+=rate) {
    const to=Math.min(frames,from+rate);
    left.fill(0);right.fill(0);
    active=active.filter(p=>p.end>from);
    while (next<players.length && players[next].start<to) active.push(players[next++]);
    for (const p of active) play(p,from,to,left,right);
    for (let i=from;i<to;i++) {
      const a=i%roomL.length,b=i%roomR.length;
      const l=left[i-from],r=right[i-from],u=roomL[a],v=roomR[b];
      roomL[a]=l+.38*v+.22*u;
      roomR[b]=r+.38*u-.22*v;
      const wet=.18*Math.min(1,(frames-i-1)/(rate*.24));
      const dry=mono?.[i] || 0;
      if (channels===2) {
        write(offset,l+wet*u+dry);
        write(offset+2,r+wet*v+dry);
      } else write(offset,(l+r+wet*(u+v))*.5+dry);
      offset+=channels*2;
    }
  }
}
