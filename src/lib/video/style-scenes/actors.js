import {at,box,brush,circle,clamp,fade,gradient,group,headline,line,oval,path,seq,stars,stroke,text} from "./stage.js";

function face(s,who,variant,skin,hair,coat,beat) {
  const {mode,tween,layer}=s;
  const name="eyes"+who;
  const surprise=mode==="react" && who===s.focus;
  const fringe=variant%2?
    "M-67 -32Q-68 -110 0 -111Q80 -106 69 -16L52 -36 43 -58 38 -34Q-8 -46 -25 -68Q-34 -45 -67 -32":
    "M-66 -32Q-91 -76 -48 -92L-58 -113 -21 -104Q3 -137 39 -110Q83 -115 74 -50L58 -19 40 -66Q10 -35 -19 -38L-16 -57Q-32 -38 -66 -32";
  const eyes=[-1,1].map(d=>at(26*d,-18,
    oval(0,0,12,surprise?19:15,"#fff")+oval(4,0,7,12,hair)+circle(6,-5,3,"#fff")+
    line(`M-11 -23Q0 ${surprise?-32:-27} 12 -21`,hair,5))).join("");
  const t=clamp(beat+.07,.14,.68);
  tween(name,t,t+.018,{opacity:1},{opacity:.02});
  tween(name,t+.024,t+.042,{opacity:.02},{opacity:1});
  const eyebrows=layer(name,eyes,0,-16);
  const mouth="mouth"+who;
  tween(mouth,t+.05,t+.15,{scale:.56},{scale:1.12});
  tween(mouth,t+.16,t+.24,{scale:1.12},{scale:.6});
  return (who%2?path("M-64 -57Q-110 -2 -77 69L-18 75H78Q92 8 63 -63Z",hair):"")+
    circle(-61,-8,13,skin,stroke("#231c31",4))+circle(61,-8,13,skin,stroke("#231c31",4))+
    path("M-62 -60Q-85 33 -9 47Q42 54 61 5Q70 -41 48 -71Z",skin,stroke("#231c31",5))+
    path(fringe,hair,stroke("#231c31",5))+
    line("M-47 -76Q-25 -89 -8 -83M0 -88L10 -92",coat,6,.66)+
    oval(-39,4,12,6,"#ff866a",.5)+oval(40,4,12,6,"#ff866a",.5)+eyebrows+
    layer(mouth,surprise?oval(7,19,10,11,"#512939"):
      path("M-7 14Q9 20 23 12Q10 40 -7 14Z","#df615a",stroke("#442039",3)),8,18);
}

// Each arm has its own shoulder, elbow and palm coordinate frame. Rotating
// a joint moves its entire subtree. Mirroring the parent preserves handedness.
function actor(s,who,variant,walk,plain,beat,previousPose,pose) {
  const {id,k,a,mode,layer,tween}=s;
  const stick=id==="stick",wood=id==="puppet",mono=id==="mono",ink=plain?k:"#202131";
  const skin=plain?ink:wood?"#e5aa65":variant?"#ffd9ad":"#ffe4c7";
  const coat=plain?ink:variant?a:mono?"#d5d5d5":wood?"#278a8b":"#4581ed";
  const hair=plain?ink:variant?"#563249":"#232949";
  const limb=(d,color,w)=>line(d,ink,w+(plain?0:7))+line(d,color,w);
  const joint=y=>wood?circle(0,y,10,"#fcebba",stroke(ink,3))+circle(0,y,4,ink):"";
  // A stride alternates loading and swing. Keep feet close to the baseline
  // while the knee of the trailing leg folds under the moving hip.
  const start=walk?.06:clamp(beat,.05,.69);
  const stop=walk?.87:Math.min(.96,start+.32);
  function pivot(key,child,angles,begin=start,end=stop) {
    const target=key+who;
    const count=angles.length-1;
    if (previousPose?.[key]!==undefined) angles[0]=previousPose[key];
    pose[key]=angles.at(-1);
    for (let i=0;i<count;i++) tween(target,begin+(end-begin)*i/count,begin+(end-begin)*(i+1)/count,
      {rotate:angles[i]},{rotate:angles[i+1]},"inOut");
    return layer(target,child);
  }
  function leg(front) {
    const len=plain?54:34,weight=plain?11:21;
    const shoe=path(`M-9 ${len-7}Q21 ${len-10} 25 ${len+6}H-10Z`,ink);
    const shin=pivot(front?"shin":"calf",limb("M0 0V"+len,ink,weight)+shoe+joint(0),
      walk?(front?[1,7,39,6,1,7,39,6,1]:[39,6,1,7,39,6,1,7,39]):[5,4]);
    const thigh=limb("M0 0V"+len,ink,weight)+at(0,len,shin)+joint(0);
    const angles=walk?(front?[-30,0,22,-22,-30,0,22,-22,-30]:[22,-22,-30,0,22,-22,-30,0,22]):
        front?[-16,-19]:[15,14];
    return at((plain?0:15)*(front?1:-1),-2,pivot(front?"thigh":"hip",thigh,angles));
  }
  function arm(front) {
    const length=plain?43:32,weight=plain?10:23;
    const palm=circle(0,length,plain?6:14,skin,stroke(ink,plain?1:4))+
      (!plain && front?line(`M-6 ${length}l-9 8`,skin,8):"");
    const fore=limb(`M0 0V${length-5}`,skin,weight*.7)+palm+joint(0);
    const point=mode==="point" || mode==="react" || mode==="talk";
    const elbow=pivot(front?"elbow":"rearElbow",fore,
      walk?[-18,-28,-10,-28,-18]:front?[-26,point?-75:-42,-58,-28]:[-18,-35,-15]);
    const upper=limb(`M0 0V${length}`,coat,weight)+at(0,length,elbow)+joint(0);
    return at((front?1:-1)*(plain?0:23),-65,pivot(front?"shoulder":"back",upper,
      walk?(front?[29,-26,29,-26,29]:[-26,29,-26,29,-26]):
        front?[-12,point?-63:-27,-38,-19]:[22,35,18]));
  }
  const head=stick?circle(0,-27,30,s.p,stroke(ink,10))+circle(13,-32,3.6,ink)+line("M13 -17Q18 -14 23 -18",ink,3):
    plain?circle(0,-25,27,ink)+path("M21 -37L33 -22L22 -19Z",ink):
    at(0,-30,face(s,who,variant,skin,hair,coat,beat),.86);
  const torso=plain?line("M0 0L-1 -64L2 -83",ink,stick?13:27):
    path("M-37 -4L-31 -58Q0 -94 30 -58L39 -4Z",coat,stroke(ink,6))+
    path("M-20 -67L0 -43L19 -67",skin,stroke(ink,4))+line("M0 -41V-7",ink,3);
  const body=arm(false)+torso+at(0,-84,pivot("neck",head,[0,mode==="react"?-12:8,-4,1],.13,.84))+arm(true);
  return leg(false)+leg(true)+pivot("torso",body,walk?[6,9,6,9,6]:[-2,5,-1]);
}
function skyline(s) {
  const {w,h,a,k,p,id}=s;
  const shadow=id==="shadow",moon=shadow?a:k;
  return `<defs>${gradient("twilight",[[p],[shadow?"#45314c":"#353535"],[moon,.8]],false,90)}</defs>`+
    box(0,0,w,h,"url(#twilight)")+stars(w,h,k,40)+circle(w*.74,h*.4,104,moon,'opacity=".86"')+
    seq(2,j=>s.move("sky"+j,seq(13,i=>{
      const y=h*(.42+((i*13+j*31)%23)/100+j*.12);
      return box(i*91-100,y,103,h,p,0,`opacity="${.35+j*.48}"`)+
        seq(4,r=>box(i*91-86+r*17,y+18,8,14,k,1,'opacity=".32"'));
    }),0,1,{x:0},{x:-23*(j+1)}));
}
export function actorScene(s) {
  const {id,tall,w,h,k,a,p,items,mode,focus,caption,enter,finish,move}=s;
  const comic=id==="comic",wood=id==="puppet",stick=id==="stick",noir=id==="mono" || id==="shadow";
  const gap=stick && mode==="gap";
  const walk=mode==="walk" || gap;
  const count=walk?1:Math.min(2,items.length);
  const prior=s.prior?.cast || [];
  const names=items.slice(0,count).map(row=>row.label);
  const retained=prior.filter(character=>names.includes(character.label));
  const steady=!walk && !s.prior?.walking && prior.length===count && names.every((name,i)=>prior[i]?.label===name);
  const reserved=new Set(retained.map(character=>character.variant));
  const cast=names.map(label=>{
    const old=retained.find(character=>character.label===label);
    const variant=old?.variant ?? (reserved.has(0)?1:0);
    reserved.add(variant);
    return {label,variant,pose:{}};
  });
  const ground=h*.826;
  const color=comic?"#211a2c":k;
  let scene=noir?skyline(s):box(0,0,w,h,"url(#dots)",0,'opacity=".46"');
  if (comic) {
    scene+=path(`M-8 0H${w*.56}L${w*.43} ${h}H-8Z`,"#fffdf3",stroke(k,10))+
      fade(seq(45,i=>at(w*.75,h*.64,path("M0 -135L-12 -740H12Z","#fff"),1,i*8)),.54)+
      box(0,0,w,h,"url(#dots)",0,'opacity=".54"')+
      path(`M0 0H${w}V${h*.16}L0 ${h*.19}Z`,k);
  }
  if (gap) {
    scene+=path(`M0 ${ground}H${w*.57}l44 195H0ZM${w*.76} ${ground}H${w}V${h}H${w*.7}Z`,"#e4d8c1",stroke(k,8))+
      line(`M${w*.82} ${ground}v-115`,k,6)+path(`M${w*.82} ${ground-112}l80 18 -80 28Z`,a,stroke(k,4));
  } else if (wood || noir || stick) {
    scene+=box(0,ground,w,h,k)+line(`M0 ${ground}H${w}`,a,6);
    if (wood) scene+=seq(12,i=>line(`M${i*w/11} ${ground}l${(i-5)*20} 220`,p,1,.42));
  }
  const mainColor=comic?p:k;
  const title=comic?headline(38,tall?108:65,s.heading,tall?50:48,mainColor,w-100,"start",900,brush):
    caption(42,tall?119:85,w-93,k,44,noir?brush:undefined);
  const scale=tall?1.35:Math.min(stick || noir?1.13:1.08,(h*.826-200)/(stick || noir?255:306));
  for (let i=0;i<count;i++) {
    const x=count===1?w*.32:w*(i?.745:.245),y=ground-(stick || noir?(walk?101:113):73)*scale;
    const beat=s.cue(i,count),last=steady?prior[i]?.pose:null;
    const character=actor(s,i,cast[i].variant,walk,stick || noir,beat,last,cast[i].pose);
    const drawing=oval(0,ground-y,80,11,"#151728",.17)+
      group(character,`transform="scale(${i?-scale:scale} ${scale})"`);
    const start=walk?w*.16:x;
    const end=walk?w*.465:x;
    scene+=at(start,y,move("person"+i,drawing,.06,.87,{x:0,y:walk?1:steady?0:5},{x:end-start,y:0},0,0,walk?"linear":"inOut"));
    if (wood) scene+=line(`M${x-53} 0V${y-33}M${x+52} 0V${y-50}`,k,1.5,.52);
    const row=items[i];
    if (walk) continue;
    const bx=x-(i?1:-1)*(tall?0:32),by=tall?h*.335:comic?149:143;
    const bw=Math.min(tall?245:345,w*.394);
    const bubble=box(-bw/2,-42,bw,78,"#fffef6",comic?15:32,stroke(color,comic?5:3))+
      path("M-22 33L-30 55L10 32","#fffef6",stroke(color,comic?5:3))+
      line("M-20 33H9","#fffef6",8)+
      text(0,7,row.note || row.label,32,noir?"#191820":color,bw-30,"middle",900,comic?brush:undefined);
    scene+=at(bx,by,enter("say"+i,bubble,beat,-15),1,comic?(i?4:-3):0);
  }
  if (walk || items.length>2) {
    const x=w*.66,y=h*.39;
    const outline=noir?('paint-order="stroke" stroke="'+p+'" stroke-width="6"'):"";
    scene+=enter("answer",text(x,y,items[focus].label,41,noir?k:a,w*.46,"middle",850,undefined,outline)+
      text(x,y+40,items[focus].note,24,k,w*.46,"middle",600,undefined,outline),.42);
  }
  if (comic) scene+=box(5,5,w-10,h-10,"none",0,stroke(k,12));
  if (id==="mono") scene+=box(0,h*.88,w,h*.12,p);
  return finish(scene+title,{cast,walking:walk});
}
