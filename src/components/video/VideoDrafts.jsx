"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { defaultArt } from "@/lib/video/illustrations";

const Drafts = createContext(null);
const Selection = createContext(null);
const empty = { mode: "html", html: { prompt: "", ratio: "16:9", duration: 12 }, svg: { prompt: "", ratio: "1:1", duration: 6 } };

// The home composer and the new-project screen edit the same in-memory drafts.
// No prompt text in history, storage or analytics. Discard on logout/account switch.
export function VideoDraftProvider({ userId, children }) {
  const [state, setState] = useState(() => ({ ...empty, userId }));
  if (state.userId !== userId) setState({ ...(!state.userId && userId ? state : empty), userId });
  const setMode = useCallback(mode => setState(current => current.mode === mode ? current : { ...current, mode }), []);
  // Both film formats share the text, media and audio. Keep the inactive
  // format's choices in this draft only, never in the request or the URL.
  const illustrated = !!state.html.illustration;
  const setIllustrated = useCallback(enabled => setState(current => {
    const { html } = current;
    if (enabled === !!html.illustration) return current;
    const patch = enabled
      ? { illustration: html.lastIllustration || defaultArt }
      : { lastIllustration: html.illustration, illustration: null };
    return { ...current, html: { ...html, ...patch } };
  }), []);
  const handoff=useCallback((origin,kind,template)=>setState(current=>{
    if (current.userId) return current;
    return {...current,mode:kind,resume:{origin,kind,template}};
  }),[]);
  const consume=useCallback(origin=>setState(current=>current.resume?.origin===origin?{...current,resume:null}:current),[]);
  // 首页的“软件操作教程”场景：切到讲解视频，并请输入框把“操作演示”的说明面板打开。
  const askDemo=useCallback(()=>setState(current=>({...current,mode:"html",html:{...current.html,demoAsk:true}})),[]);
  const resume=state.userId?state.resume:null;
  const selection = useMemo(() => ({ mode: state.mode, setMode, illustrated, setIllustrated, handoff, resume, consume, askDemo }),
    [state.mode, setMode, illustrated, setIllustrated, handoff, resume, consume, askDemo]);
  return <Selection.Provider value={selection}>
    <Drafts.Provider value={{ state, setState }}>{children}</Drafts.Provider>
  </Selection.Provider>;
}

export function useVideoMode() {
  return useContext(Selection);
}

export function useVideoDrafts() {
  const { state, setState } = useContext(Drafts);
  return {
    draft: kind => state[kind],
    edit: (kind, patch) => setState(current => ({ ...current, [kind]: { ...current[kind], ...(patch.style?{illustration:null}:{}), ...patch } })),
    // 并发的更新（比如几张截图同时传完）要基于最新的草稿来改，不能用渲染时的旧值。
    change: (kind, update) => setState(current => {
      const next = update(current[kind]);
      return next === current[kind] ? current : { ...current, [kind]: next };
    }),
    clear: kind => setState(current => current[kind] === state[kind] ? { ...current, [kind]: empty[kind] } : current),
  };
}
