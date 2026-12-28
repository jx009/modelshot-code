import {describe,expect,it} from "vitest";
import {castLibrary,handoffContext,reuseDrawings} from "../../src/lib/domain/studio/animation-cast.js";
import {checkScene} from "../../src/lib/domain/studio/animation-checks.js";

const symbol=(name,body='<circle r="1"/>')=>`<symbol id="cast-${name}" viewBox="0 0 8 8">${body}</symbol>`;
const canvas=body=>`<svg viewBox="0 0 100 100">${body}</svg>`;
const defining=(...symbols)=>({html:canvas("<defs>"+symbols.join("")+'</defs><rect class="focus" width="4" height="4"/>'),css:"",
  tracks:[{target:".focus",start:0,duration:.4,from:{x:0},to:{x:10}}]});
const film=(...shots)=>new Map(shots.map((shot,i)=>["scenes/"+(i+1)+".json",JSON.stringify(shot)]));
const names=(count,prefix="icon")=>Array.from({length:count},(_,i)=>prefix+i);

describe("shared drawings in a long film",()=>{
  it("resolves a figure however many were drawn before it",()=>{
    // The first two shots already introduce twelve figures, as a long history film does.
    const files=film(defining(...names(8).map(name=>symbol(name))),defining(...names(4,"extra").map(name=>symbol(name))),
      defining(symbol("palace-leaf",'<path d="M0 0L4 8"/>')));
    expect(castLibrary(files).size).toBe(13);
    const html=reuseDrawings(files,canvas('<use class="focus" href="#cast-palace-leaf" width="8" height="8"/>'),false,{index:5});
    expect(html).toContain('id="cast-palace-leaf"');
    expect(html).toContain('d="M0 0L4 8"');
    // Only the figure that was asked for is copied in.
    expect(html).not.toContain("cast-icon0");
    expect(()=>checkScene({...defining(),html},2)).not.toThrow();
    // A name nobody drew is still an error the model has to correct.
    expect(()=>reuseDrawings(files,canvas('<use href="#cast-never-drawn"/>'),false,{index:5})).toThrow("Unknown reusable drawing #cast-never-drawn");
  });

  it("keeps the first portable drawing of a name and skips ones a later shot could not show",()=>{
    const files=film(defining(symbol("bird",'<path id="inner" d="M0 0"/>')),defining(symbol("bird",'<path d="M1 1"/>')),
      defining(symbol("bird",'<path d="M2 2"/>')));
    expect(castLibrary(files).get("cast-bird")).toMatchObject({last:3});
    const html=reuseDrawings(files,canvas('<use href="#cast-bird"/>'),false,{index:4});
    expect(html).toContain('d="M1 1"');
    expect(html).not.toContain('d="M2 2"');
    expect(castLibrary(film(defining(symbol("label","<text>甲</text>")))).has("cast-label")).toBe(false);
  });

  it("offers the figures seen most recently and never a reference that cannot resolve",()=>{
    const shots=names(60,"actor").map(name=>defining(symbol(name)));
    // The newest shot shows an early figure again beside one that only it can display.
    const frame={html:canvas("<defs>"+symbol("actor0")+symbol("caption","<text>甲</text>")+
      '</defs><use href="#cast-actor0" x="1" y="2"/><use href="#cast-caption"/><use href="#cast-actor59"/>'),css:"",tracks:[]};
    const files=film(...shots,frame);
    const context=JSON.parse(handoffContext(files,frame,62));
    const offered=context.cast.map(item=>item.id);
    expect(offered).toHaveLength(48);
    expect(offered[0]).toBe("cast-actor0");
    expect(offered).toContain("cast-actor59");
    expect(offered).not.toContain("cast-actor5");
    expect(offered).not.toContain("cast-caption");
    expect(context.cast[0]).toEqual({id:"cast-actor0",viewBox:[0,0,8,8]});
    expect(context.previousUses.map(use=>use.href)).toEqual(["#cast-actor0","#cast-actor59"]);
    // A name outside the offered list still resolves when the model remembers it.
    expect(reuseDrawings(files,canvas('<use href="#cast-actor5"/>'),false,{index:62})).toContain('id="cast-actor5"');
  });
});
