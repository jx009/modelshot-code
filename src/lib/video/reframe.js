// Preview and renderer share a non-destructive camera transform. Vector art,
// authored titles and subtitles get a fresh layout; arbitrary AI artwork keeps
// its own design coordinate system and never receives non-uniform scaling.
export function reframePlan(scenes,oldRatio,ratio,frames) {
  return scenes.map((scene,i)=>{
    const focus=frames[i];
    const source=scene.camera?.source || oldRatio;
    const camera={source,ratio,fit:focus.fit,x:focus.x,y:focus.y,zoom:focus.zoom};
    return {...scene,camera,...(scene.panels?{panels:scene.panels.map(panel=>({...panel,camera:{...camera,source:panel.camera?.source || oldRatio}}))}:{})};
  });
}
export function cameraLayout(camera,film,size) {
  if (!camera) return null;
  const [width,height]=size(camera.ratio),[w,h]=size(camera.source);
  const cover=camera.fit==="cover";
  if (film && !cover && camera.zoom===1 && camera.source!==camera.ratio) {
    const tall=height>=width;
    const type=Math.round(Math.min(width/(tall?11:19),height/10,72));
    return {css:`
      .copy{left:7%;width:${tall?86:36}%;top:${tall?9:26}%}
      .mark{left:${tall?5:43}%;top:${tall?27:7}%;width:${tall?90:55}%;height:${tall?54:78}%}
      .badge{left:${tall?69:78}%;top:62%;width:${tall?23:15}%}
      .number{font-size:${Math.round(type*.34)}px}h1{font-size:${type}px}
      .shade{background:linear-gradient(${tall?180:90}deg,#080c14db,#080f1840 90%)}
    `};
  }
  const scale=(cover ? Math.max : Math.min)(width/w,height/h)*camera.zoom;
  return {w,h,scale,left:(width-w*scale)*camera.x/100,top:(height-h*scale)*camera.y/100};
}
