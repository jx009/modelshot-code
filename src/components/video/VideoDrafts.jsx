"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

const Drafts = createContext(null);
const Selection = createContext(null);
const empty = { mode: "html", html: { prompt: "", ratio: "16:9", duration: 12 }, svg: { prompt: "", ratio: "1:1", duration: 6 } };

// The home composer and the new-project screen edit the same in-memory drafts.
// No prompt text in history, storage or analytics. Discard on logout/account switch.
export function VideoDraftProvider({ userId, children }) {
  const [state, setState] = useState(() => ({ ...empty, userId }));
  if (state.userId !== userId) setState({ ...(!state.userId && userId ? state : empty), userId });
  const setMode = useCallback(mode => setState(current => current.mode === mode ? current : { ...current, mode }), []);
  const handoff=useCallback((origin,kind,template)=>setState(current=>{
    if (current.userId) return current;
    return {...current,mode:kind,resume:{origin,kind,template}};
  }),[]);
  const consume=useCallback(origin=>setState(current=>current.resume?.origin===origin?{...current,resume:null}:current),[]);
  const resume=state.userId?state.resume:null;
  const selection = useMemo(() => ({ mode: state.mode, setMode,handoff,resume,consume }), [state.mode, setMode,handoff,resume,consume]);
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
    clear: kind => setState(current => current[kind] === state[kind] ? { ...current, [kind]: empty[kind] } : current),
  };
}
