// All layer coordinates are percentages of the unrotated output frame.
// Convert pointer deltas to screen pixels before undoing a rotation: using
// percentages directly would distort drag vectors on tall or wide frames.
const round=n=>Math.round(n*1000)/1000;
const clamp=(n,lo,hi)=>round(Math.max(lo,Math.min(hi,n)));
const angle=n=>round(((n+540)%360+360)%360-180);
export function transformLayer(layer,mode,origin,point,rect,shift=false) {
  const {width,height}=rect;
  if (!(width>0 && height>0)) return layer;
  const dx=point.x-origin.x,dy=point.y-origin.y;
  const cx=layer.x+layer.w/2,cy=layer.y+layer.h/2;
  if (mode==='rotate') {
    const bearing=p=>Math.atan2(p.y-cy*height/100,p.x-cx*width/100);
    const rotation=layer.rotation+(bearing(point)-bearing(origin))*180/Math.PI;
    return {...layer,rotation:angle(shift?Math.round(rotation/15)*15:rotation)};
  }
  if (mode==='resize') {
    const r=layer.rotation*Math.PI/180;
    const w=layer.w+200*(dx*Math.cos(r)+dy*Math.sin(r))/width;
    const h=layer.h+200*(-dx*Math.sin(r)+dy*Math.cos(r))/height;
    const maxW=2*Math.min(cx,100-cx),maxH=2*Math.min(cy,100-cy);
    const ratio=Math.max(2/layer.w,2/layer.h,Math.min(maxW/layer.w,maxH/layer.h,Math.max(w/layer.w,h/layer.h)));
    const nextW=clamp(shift?layer.w*ratio:w,2,maxW),nextH=clamp(shift?layer.h*ratio:h,2,maxH);
    return {...layer,w:nextW,h:nextH,x:clamp(cx-nextW/2,0,100-nextW),y:clamp(cy-nextH/2,0,100-nextH)};
  }
  const x=layer.x+100*dx/width,y=layer.y+100*dy/height;
  const snap=(value,size)=>shift && Math.abs(value+size/2-50)<2?50-size/2:value;
  return {...layer,x:clamp(snap(x,layer.w),0,100-layer.w),y:clamp(snap(y,layer.h),0,100-layer.h)};
}
export function nudgeLayer(layer,key,shift=false,resize=false) {
  const step=shift?5:.5;
  if (key==='[' || key===']') return {...layer,rotation:angle(layer.rotation+(key==='['?-1:1)*(shift?15:1))};
  const delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[key];
  if (!delta) return layer;
  const [x,y]=delta;
  if (resize) return {...layer,w:clamp(layer.w+x,2,100-layer.x),h:clamp(layer.h+y,2,100-layer.y)};
  return {...layer,x:clamp(layer.x+x,0,100-layer.w),y:clamp(layer.y+y,0,100-layer.h)};
}
