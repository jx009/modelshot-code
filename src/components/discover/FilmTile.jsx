"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { filmPictures } from "@/lib/video/animation-media";
import { baseCover,filmPreview } from "@/lib/video/film-art";
import {filmImage,posterUrl} from "@/lib/video/film-templates";
import { usePageVisible } from "@/components/ui/LocalNavigation";

// Only mounted, visible tiles participate. At most one moving work per wall column.
const columns = new Map();
function register(column, node, setActive) {
  const members = columns.get(column) || new Map();
  columns.set(column, members);
  const refresh = () => {
    const best = [...members.values()].sort((a,b) => b.ratio - a.ratio)[0];
    for (const member of members.values()) member.setActive(member === best && best.ratio > 0);
  };
  const observer = new IntersectionObserver(([entry]) => {
    members.set(node, { ratio:entry.intersectionRatio, setActive });
    refresh();
  }, {threshold:[0,.25,.5,.75,1]});
  observer.observe(node);
  return () => { observer.disconnect(); members.delete(node); refresh(); if (!members.size) columns.delete(column); };
}

export function useFilmPreview(item, zh, card = false, portrait = false,attempt=0) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!item) return;
    const controller = new AbortController();
    const save = value => { if (!controller.signal.aborted) setResult({item,zh,attempt,...value}); };
    (item.builtin?Promise.resolve({}):filmPictures(item.id, controller.signal, card)).then(images => {
      // Recompose quick-start titles at card size. Never crop text out of a landscape frame.
      const recipe = portrait && (item.kind === "html" || item.builtin) ? {...item, ratio:"4:5"} : item;
      save({film:filmPreview(recipe, zh, images)});
    }).catch(() => save({error:true}));
    return () => controller.abort();
  }, [item, zh, card, portrait,attempt]);
  return item && result?.item === item && result.zh === zh && result.attempt===attempt ? result : null;
}

function Stage({item, zh, portrait, playing, offset}) {
  const frame = useRef(null);
  const result = useFilmPreview(item, zh, true, portrait);
  const film = result?.film;
  useEffect(() => {
    const el = frame.current;
    if (!el || !film) return;
    const resize = new ResizeObserver(([{contentRect:r}]) => {
      const scale = Math.min(r.width/film.width,r.height/film.height);
      el.style.transform = `translate(-50%,-50%) scale(${scale})`;
    });
    resize.observe(el.parentElement);
    const send = (type,time) => el.contentWindow?.postMessage({type,time},"*");
    const message = event => {
      const data = event.data;
      if (event.source !== el.contentWindow || data?.source !== "animation-preview") return;
      if (data.type === "ready") send(playing ? "play" : "seek", playing ? offset % film.duration : Math.min(2,film.duration*.2));
      if (playing && data.ended) send("play",0);
    };
    window.addEventListener("message",message);
    send("probe");
    return () => { send("pause"); resize.disconnect(); window.removeEventListener("message",message); };
  },[film, playing, offset]);
  return film ? <iframe title={zh ? item.title : item.titleEn} tabIndex={-1} sandbox="allow-scripts" referrerPolicy="no-referrer" ref={frame} width={film.width} height={film.height} srcDoc={film.preview}/> : null;
}

export default function FilmTile({item, zh, playing, column, offset=0, portrait=false, paused=false}) {
  const ref = useRef(null), page = usePageVisible();
  const [inView,setInView] = useState(false), [moving,setMoving] = useState(false);
  const [allowed,setAllowed] = useState(false);
  const [failed,unavailable]=useState(null);
  const cover=posterUrl(item,zh);
  const hasCover=cover && failed!==cover;
  const wall = column !== undefined;
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setAllowed(!document.hidden && !reduce.matches && !navigator.connection?.saveData);
    update();
    reduce.addEventListener("change",update);
    document.addEventListener("visibilitychange",update);
    const node = ref.current;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(node);
    const unregister = wall && register(column,node,setMoving);
    return () => {
      observer.disconnect(); if (unregister) unregister();
      reduce.removeEventListener("change",update); document.removeEventListener("visibilitychange",update);
    };
  },[column,wall]);
  // Recompose the still at the same quick-start ratio as the moving tile.
  // Vector adaptations can also recover from an unavailable editorial image.
  const coverVisible=page && inView && (item.builtin || item.adaptation && !hasCover);
  const vector=useMemo(()=>coverVisible?encodeURIComponent(baseCover(portrait?{...item,ratio:"4:5"}:item,zh)):null,[coverVisible,item,zh,portrait]);
  const art = !item.builtin && filmImage(item.id,"art",true);
  const play = allowed && !paused && (wall ? moving : playing);
  return <span className="film-tile" ref={ref} aria-hidden="true" style={{backgroundImage:!hasCover && art ? `url("${art}")` : undefined}}>
    {vector && <span style={{position:"absolute",inset:0,background:`center / ${portrait?"contain":"cover"} no-repeat url("data:image/svg+xml,${vector}")`}}/>}
    {page && inView && hasCover && <Image unoptimized fill alt="" loading="lazy" decoding="async" style={{objectFit:portrait?"contain":"cover",opacity:1,filter:"none",transform:"none"}} src={cover} onError={()=>unavailable(cover)}/>}
    {page && inView && (play || !vector && !item.builtin && !hasCover && (!wall || !art)) && <Stage {...{item,zh,portrait,offset}} playing={play}/>}
  </span>;
}
