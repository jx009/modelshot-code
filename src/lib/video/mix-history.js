// One history entry per interaction. Several setters fired by the same action
// (e.g. replacing all voices with one upload) must travel together on undo.
export function mixHistory(base,recovered) {
  return {base,present:recovered || base,past:recovered?[base]:[],future:[],group:null};
}
export function mixReducer(state,action) {
  if (action.type==='reset') return mixHistory(state.base);
  if (action.type==='undo' || action.type==='redo') {
    const [from,to]=action.type==='undo'?['past','future']:['future','past'];
    if (!state[from].length) return state;
    return {...state,present:state[from].at(-1),[from]:state[from].slice(0,-1),[to]:[...state[to],state.present],group:null};
  }
  const {key,value,group}=action;
  const next=typeof value==='function' ? value(state.present[key]):value;
  if (Object.is(state.present[key],next)) return state;
  const updated={...state.present,[key]:next};
  // The editor uses base identity to detect unsaved work. Restoring the
  // last changed level should clear that flag while remaining undoable.
  const present=Object.keys(updated).every(k=>Object.is(updated[k],state.base[k])) ? state.base : updated;
  const past=group===state.group ? state.past:[...state.past.slice(-39),state.present];
  return {...state,group,past,present,future:[]};
}
