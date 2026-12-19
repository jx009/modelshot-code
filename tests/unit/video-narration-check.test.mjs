import {describe,expect,it} from "vitest";
import {mixGraph,verifyNarration} from "../../src/workers/animation-audio.mjs";

const voice={kind:"voice",shot:3,start:0,length:2,volume:.8,loop:false};
const tone=(n,level=5000)=>Int16Array.from({length:n},(_,i)=>level*Math.sin(.31*i));
const music=(i)=>Math.cos(.17*i)*2200;
const mixed=source=>Int16Array.from(source,(v,i)=>.7*v+music(i));

describe("preflight and post-mux narration",()=>{
  it("uses zero-based inputs for the audio-only pass and keeps the timed dry stem",()=>{
    const tracks=[{...voice,offset:.2,tempo:1.1},{...voice,kind:"score"}];
    const graph=mixGraph(tracks,2,true,0);
    expect(graph.filter).toContain("[0:a]atrim=start=0.2");
    expect(graph.filter).toContain("[1:a]atrim=start=0");
    expect(graph.filter).toContain("asplit=2[a0][dry0]");
    expect(graph.filter).not.toContain("dry1");
    expect(mixGraph(tracks,2).filter).toContain("[2:a]atrim");
  });
  it("does not reject faint breath/noise at either edge masked by music",()=>{
    const ref=tone(16000);
    for (let i=0;i<ref.length;i++) if (i<1280 || i>=14080) ref[i]=40*Math.sin(i*.31);
    const decoded=mixed(ref);
    expect(verifyNarration(ref,decoded,[voice])).toBe(1);
    decoded.fill(0,1280,2560);
    expect(()=>verifyNarration(ref,decoded,[voice])).toThrow();
  });
  it("checks quiet takes independently and allows submillisecond resampling",()=>{
    const ref=tone(32000);
    ref.set(tone(16000,100),16000);
    const decoded=Int16Array.from(ref,(_,i)=>ref[i-5] || 0);
    const shots=[voice,{...voice,start:2}];
    expect(verifyNarration(ref,decoded,shots)).toBe(2);
    decoded.fill(0,16000);
    expect(()=>verifyNarration(ref,decoded,shots)).toThrow();
  });
  it.each([[0,1600],[4000,8800],[14080,16000]])("rejects missing audible samples %i to %i",(start,end)=>{
    const ref=tone(16000),actual=mixed(ref);
    for (let i=start;i<end;i++) actual[i]=music(i);
    expect(()=>verifyNarration(ref,actual,[voice])).toThrow(expect.objectContaining({code:"ANIMATION_MIX_MISMATCH",shot:3}));
  });
  it("rejects music alone, empty reference and a short decode, with a reason",()=>{
    const ref=tone(16000),empty=new Int16Array(ref.length);
    expect(()=>verifyNarration(ref,mixed(empty),[voice])).toThrow();
    expect(()=>verifyNarration(empty,empty,[voice])).toThrow(expect.objectContaining({reason:"silent-source"}));
    expect(()=>verifyNarration(ref,ref.subarray(0,14000),[voice])).toThrow(expect.objectContaining({reason:"truncated"}));
    expect(verifyNarration(empty,empty,[{...voice,kind:"music"}])).toBe(0);
  });
});
