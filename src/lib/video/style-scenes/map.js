import {coastlines,places} from "./geography.js";
import {at,box,circle,clamp,fade,glow,gradient,grid,line,mono,orderedActions,path,ring,round,seq,serif,stroke,text,widthOf} from "./stage.js";

const named={
  "长安":[108.94,34.26],"西安":[108.94,34.26],"洛阳":[112.45,34.62],"开封":[114.31,34.8],
  "敦煌":[94.66,40.14],"喀什":[75.99,39.47],"撒马尔罕":[66.98,39.65],"巴格达":[44.37,33.32],
  "临安":[120.16,30.25],"杭州":[120.16,30.25],"大都":[116.4,39.9],"南京":[118.8,32.06],
  "苏州":[120.58,31.3],"扬州":[119.42,32.39],"泉州":[118.59,24.91],"广州":[113.26,23.13],
  "北京":[116.4,39.9],"东京":[139.69,35.68],"上海":[121.47,31.23],"新加坡":[103.82,1.35],
  "旧金山":[-122.42,37.78],"纽约":[-74,40.71],"成都":[104.07,30.57],"重庆":[106.55,29.56],
  "伊斯坦布尔":[28.98,41.01],"罗马":[12.49,41.9],"伦敦":[-.13,51.51],"巴黎":[2.35,48.85],
  "悉尼":[151.21,-33.87],"迪拜":[55.27,25.2],"孟买":[72.88,19.08],"开罗":[31.24,30.04],
  "巴塞罗那":[2.17,41.38],"那不勒斯":[14.27,40.85]
};
export function locate(row) {
  const key=row.label.toLowerCase().replace(/市$/,"");
  if (Object.hasOwn(named,key)) return named[key];
  if (Object.hasOwn(places,key)) return places[key];
  return row.lon!=null && row.lat!=null?[row.lon,row.lat]:null;
}

const digits="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
let land;
function rings() {
  return land ||= coastlines.map(ring=>{
    const value=i=>(digits.indexOf(ring[i])*4096+digits.indexOf(ring[i+1])*64+digits.indexOf(ring[i+2]))/100;
    return Array.from({length:ring.length/6},(_,i)=>[value(i*6)-180,value(i*6+3)-90]);
  });
}
// Compact longitude interval even for routes that cross the date line.
export function projection(coords,w,h) {
  const sorted=coords.map(c=>c[0]).sort((a,b)=>a-b);
  const gaps=sorted.map((lon,i)=>(sorted[i+1]??sorted[0]+360)-lon);
  const cut=sorted[(gaps.indexOf(Math.max(...gaps))+1)%sorted.length];
  const lon=coords.map(([x])=>x<cut?x+360:x),lat=coords.map(c=>c[1]);
  const mid=arr=>(Math.min(...arr)+Math.max(...arr))/2;
  const delta=arr=>Math.max(...arr)-Math.min(...arr);
  const x0=mid(lon),y0=mid(lat);
  const aspect=Math.max(.32,Math.cos(y0*Math.PI/180));
  const sy=Math.min(w*.74/(Math.max(9,delta(lon))*aspect),h*.45/Math.max(8,delta(lat)));
  const sx=sy*aspect;
  const project=(x,y)=>[round(w*.5+(x-x0)*sx),round(h*.54-(y-y0)*sy)];
  const points=coords.map(([,y],i)=>project(lon[i],y));
  return {project,points,x0,sx,sy};
}

function clip(poly,axis,edge,dir) {
  const out=[];
  let prev=poly.at(-1);
  for (const p of poly) {
    const a=(prev[axis]-edge)*dir>=0,b=(p[axis]-edge)*dir>=0;
    if (a!==b) {
      const t=(edge-prev[axis])/(p[axis]-prev[axis]);
      out.push([prev[0]+(p[0]-prev[0])*t,prev[1]+(p[1]-prev[1])*t]);
    }
    if (b) out.push(p);
    prev=p;
  }
  return out;
}
function shoreline(camera,w,h) {
  const {project,x0,sx}=camera;
  const polys=[];
  const left=x0-w*.62/sx,right=x0+w*.62/sx;
  for (const ring of rings()) {
    for (let turn=Math.ceil((left-180)/360);turn<=Math.floor((right+180)/360);turn++) {
      let poly=ring.map(([x,y])=>project(x+360*turn,y));
      for (const [axis,bound,dir] of [[0,-100,1],[0,w+100,-1],[1,-90,1],[1,h+90,-1]]) {
        poly=clip(poly,axis,bound,dir);
        if (!poly.length) break;
      }
      if (poly.length>2) polys.push(poly);
    }
  }
  // Retain small islands at world scale without going over the shot budget.
  for (let gap=1.2;gap<=32;gap*=1.7) {
    let result="";
    for (const poly of polys) {
      let last,points="";
      for (const [x,y] of poly) {
        if (last && Math.abs(last[0]-x)+Math.abs(last[1]-y)<gap) continue;
        points+=(last?" ":"M")+Math.round(x)+" "+Math.round(y);
        last=[x,y];
      }
      result+=points+"Z";
    }
    if (result.length<=16200) return result;
  }
  return "";
}
function windRose(x,y,color) {
  return at(x,y,ring(0,0,37,color,1,.6)+ring(0,0,32,color,.8,.55)+
    seq(8,i=>at(0,0,path("M0 -37L5 -6H-5Z",i%2?"none":color,stroke(color,1)),i%2?.72:1,i*45))+
    text(0,-43,"N",16,color,40,"middle",700,serif));
}

function labelAt(pt,name,occupied,w,h) {
  const [x,y]=pt,span=Math.min(160,widthOf(name)*24)+14;
  const options=[];
  for (const dy of [-22,39,-55,72,-89,106,-121,138]) {
    for (const dx of [0,span*.62,-span*.62,span*1.2,-span*1.2]) {
      const cx=clamp(x+dx,span/2+25,w-span/2-25),cy=clamp(y+dy,h*.22+12,h*.81);
      const rect=[cx-span/2,cy-23,cx+span/2,cy+6];
      const overlap=occupied.reduce((area,r)=>area+
        Math.max(0,Math.min(r[2],rect[2])-Math.max(r[0],rect[0])+3)*
        Math.max(0,Math.min(r[3],rect[3])-Math.max(r[1],rect[1])+3),0);
      options.push({cx,cy,span,rect,score:overlap*100+Math.hypot(dx,dy)});
    }
  }
  const best=options.sort((a,b)=>a.score-b.score)[0];
  occupied.push(best.rect);
  return best;
}

export function mapScene(s) {
  const {id,w,h,p,k,a,items,mode,tall,move,enter,finish,draw,caption,carry}=s;
  const coords=items.map(locate);
  const geo=id!=="metro" && coords.every(Boolean);
  const night=id==="night-map",journal=id==="travel",fan=mode==="hub";
  const color=night?"#77eeff":journal?a:id==="atlas"?"#ffe39a":a;
  const camera=geo?projection(coords,w,h):null;
  const points=camera?.points || items.map((_,i)=>{
    const f=items.length>1?i/(items.length-1):.5;
    return tall?[w*(i%2?.68:.32),h*(.28+f*.46)]:[w*(.14+f*.72),h*(i%2?.65:.41)];
  });
  const coast=camera?shoreline(camera,w,h):"";
  const sea=night?"#153766":id==="atlas"?"#216256":journal?"#edb987":p;
  const mask=night?"url(#landDots)":journal?"#ffeed2":id==="sail"?"#256479":"#387965";
  let base=`<defs>${gradient("sea",[[sea],[p]],true)}${grid("landDots","#80c7fc",6,.72,true)}</defs>`+
    box(-100,-100,w+200,h+200,"url(#sea)")+box(0,0,w,h,"url(#grid)");
  if (coast) {
    base+=`<defs>${path(coast,mask,'id="shore" fill-rule="evenodd"')}</defs>`+
      `<use href="#shore" stroke="${k}" stroke-width="7" opacity=".08"/><use href="#shore" stroke="${k}" stroke-width="${night?.6:1.6}" stroke-opacity=".48"/>`;
  }
  const compass=geo && (id==="sail" || id==="atlas")?fade(windRose(w-78,tall?119:78,k),.88):"";
  if (journal) base+=line(`M12 12H${w-12}V${h-12}H12Z`,a,2,.52,'stroke-dasharray="14 7"');
  const occupied=points.map(([x,y])=>[x-13,y-13,x+13,y+13]);
  const labels=points.map((pt,i)=>labelAt(pt,items[i].label,occupied,w,h));
  let links="",markers="";
  const n=points.length;
  // Keep a shared geographic frame when the planner advances the focal stop.
  const mapFrame=JSON.stringify(geo?coords:null);
  const same=items.every((_,i)=>carry(i)) && s.prior?.labels.length===n && s.prior.mode===mode && s.prior.mapFrame===mapFrame;
  const active=mode==="advance"?s.focus:n-1;
  const last=same?Math.min(active,s.prior.active):-1;
  const legs=orderedActions(s,items.map((_,i)=>i).filter(i=>i>0 && i>last && i<=active));
  points.forEach(([x,y],i)=>{
    const from=i>0 && points[fan?0:i-1];
    const visible=i<=active;
    const [start,end]=legs.get(i) || [];
    const animated=legs.has(i);
    if (from) {
      const [x1,y1]=from;
      const cx=(x1+x)/2,cy=Math.max(h*.2,(y1+y)/2-Math.hypot(x-x1,y-y1)*(fan?.46:geo?.21:0));
      const d=geo?`M${x1} ${y1}Q${cx} ${round(cy)} ${x} ${y}`:`M${x1} ${y1}L${cx} ${y1} ${cx} ${y} ${x} ${y}`;
      links+=line(d,k,geo?1.7:10,.28,geo?'stroke-dasharray="5 7"':"");
      if (visible) {
        const weight=geo?3.8:9;
        links+=animated?draw("leg"+i,d,color,weight,start,end):line(d,color,weight);
        if (geo && animated) {
          const name="plane"+i;
          const sample=u=>({x:round(x1*(1-u)**2+2*cx*u*(1-u)+x*u*u),y:round(y1*(1-u)**2+2*cy*u*(1-u)+y*u*u)});
          for (let j=0;j<6;j++) s.tween(name,start+(end-start)*j/6,start+(end-start)*(j+1)/6,sample(j/6),sample((j+1)/6),"linear");
          links+=move("trail"+i,s.layer(name,glow(0,0,23)+circle(0,0,4,"#fff")),start,start+.015,{opacity:0},{opacity:1});
        }
      }
    }
    const {cx,cy,span}=labels[i];
    const off=Math.abs(cx-x)>span*.55 || Math.abs(cy-y)>45;
    const hot=i===s.focus || fan && !i;
    const dot=circle(x,y,hot?10:7,hot?a:k,stroke(p,3));
    const tag=(off?line(`M${x} ${y}L${cx} ${cy-7}`,k,1.5,.85):"")+
      text(cx,cy,items[i].label,hot?27:24,hot?color:k,span-8,"middle",750,geo && !night?serif:undefined,`paint-order="stroke" stroke="${p}" stroke-width="5"`)+dot;
    const arrival=clamp(end ?? s.cue(i),.34,.94);
    if (hot && visible) {
      markers+=move("wave"+i,ring(x,y,22,a,2.5),arrival,.99,{scale:.45,opacity:1},{scale:2.1,opacity:0},x,y);
      s.tween("wave"+i,arrival-.04,arrival,{opacity:0},{opacity:1});
    }
    markers+=animated?enter("place"+i,tag,end-.065,6,.09):fade(tag,visible?1:.48);
  });
  const center=points[s.focus],dx=(w/2-center[0])*.055,dy=(h/2-center[1])*.07;
  const view={scale:1.054,x:round(dx),y:round(dy)};
  const frame=move("journey",base+links+markers,0,.96,same?s.prior.view:{scale:1,x:0,y:0},view,w/2,h/2);
  const legend=geo || id==="metro" ? "" : /[\u3400-\u9fff]/.test(s.heading)?"路线示意":"Schematic";
  return finish(frame+compass+caption(42,tall?123:82,w-184,k,tall?43:42,id==="atlas"?serif:undefined)+
    text(w-38,47,legend,19,k,117,"end",600,mono),{active,mode,view,mapFrame});
}
