"use client";

import { animationStyles } from "@/lib/video/animation-styles";
import { Check, Sparkles } from "lucide-react";

export default function AnimationStyles({ value, onChange, zh, styles = animationStyles, disabled = false, compact = false }) {
  const title = zh ? "视觉风格" : "Visual style";
  const auto = zh ? "AI 自动选" : "Auto style";
  function move(event) {
    if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    const items = Array.from(event.currentTarget.querySelectorAll('button[role=radio]'));
    const index = items.indexOf(event.target);
    if (index < 0) return;
    event.preventDefault();
    const columns = getComputedStyle(event.currentTarget).gridTemplateColumns.split(' ').length;
    const next = { ArrowUp: index-columns, ArrowDown: index===0 ? 1 : index+columns,
      ArrowLeft: index-1, ArrowRight: index+1, Home: 0, End: items.length-1 }[event.key];
    items[Math.min(items.length-1, Math.max(0,next))].focus();
  }
  return <div className="an-styles" role="radiogroup" aria-label={title} onKeyDown={compact ? move : undefined}>
    {compact && <div className="vx-style-head">
      <strong>{title}</strong>
      <button type="button" className="vx-auto-style" role="radio" aria-checked={value===''} disabled={disabled} onClick={()=>onChange('')}>
        <Sparkles size={14}/>{auto}{value==='' && <Check size={13}/>}
      </button>
    </div>}
    {(compact ? styles : [null, ...styles]).map(style => <button key={style?.id || "auto"} type="button" disabled={disabled} role="radio" aria-checked={value === (style?.id || "")} onClick={() => onChange(style?.id || "")} className="min-w-0 rounded-xl border border-divider p-1 text-left text-xs text-secondary-text motion-safe:transition-colors aria-checked:border-primary aria-checked:text-primary">
      {style ? <span aria-hidden className="relative flex an-swatch items-center overflow-hidden rounded-lg px-2" style={{ backgroundColor: style.paper, color: style.ink }}>
        <Swatch style={style} />
      </span> : <span className="grid an-swatch place-items-center rounded-lg bg-primary-muted text-2xl text-primary">✧</span>}
      <span className="block truncate px-1 py-1.5">{style ? (zh ? style.zh : style.en) : auto}</span>
      {compact && value===style.id && <i className="vx-style-check"><Check size={12} strokeWidth={3}/></i>}
    </button>)}
  </div>;
}

// Live, local motion studies. Each design has a meaningful static reduced-motion frame.
function Swatch({ style }) {
  const { id, title, accent, ink } = style;
  return <svg viewBox="0 0 120 80" className="absolute inset-0 h-full w-full" fill="none">
    {["scroll","atlas","archive"].includes(id) ? <>
      <circle cx="81" cy="31" r="15" fill={accent} className="an-drift"/>
      {[0,1,2].map(i => <path key={i} fill={ink} opacity={.22+i*.23} d={`M-5 80V${44+i*10}l30 -16 18 8 19 -19 18 15 15 -6 30 14V80Z`}/>)}
      <path d="M10 58Q49 35 66 51T120 42" stroke={accent} strokeWidth="2" strokeDasharray="3 3" className="an-trace"/>
      <text x="10" y="27" fontSize="15" fontFamily="serif" fill={ink}>{title}</text>
    </> : ["comic","print","kinetic"].includes(id) ? <g transform="rotate(-10 60 40)">
      <path d="M8 43L21 37 10 12 50 25 71 9 76 24 115 19 97 43 112 65 58 56 16 73 23 54Z" fill={accent} className="an-drift"/>
      <text x="60" y="49" textAnchor="middle" fill={ink} fontSize="24" fontWeight="900">{title}</text>
    </g> : ["chalk","news","block","paper"].includes(id) ? <>
      {[0,1,2,3].map(i => <path key={i} fill={i===3 ? accent : ink} opacity={.5+i*.16} transform={`translate(${10+i*25} ${51-i*8})`} className="an-drift" style={{ animationDelay:`-${i*.4}s` }} d={`M0 0l10 -6 10 6v${10+i*8}l-10 6 -10 -6Z`}/>)}
      <path d="M6 41L35 27 61 30 103 10" stroke={accent} strokeWidth="2" strokeDasharray="4 3" className="an-trace"/>
    </> : id === "orbit" ? <g transform="rotate(-24 60 40)">
      {[28,38,48].map(r => <ellipse key={r} cx="60" cy="40" rx={r} ry={r*.42} stroke={accent} opacity=".7"/>)}
      <circle cx="60" cy="40" r="14" fill={accent}/><circle cx="98" cy="40" r="4" fill={ink}/>
    </g> : id === "ink" ? <g stroke={ink} strokeWidth="2" strokeLinecap="round">
      <path d="M10 27q20 -20 37 4m-7 -1 8 2 -2 -8M67 42q16 25 35 9m-6 0 7 -2 -2 7M50 39l12 -8 12 7 -2 13 -12 7 -12 -8Z"/><circle cx="24" cy="46" r="12" fill={accent}/><path d="M83 30l12 -17 14 16Z"/>
    </g> : id === "studio" ? <g transform="rotate(-24 60 40)">
      {Array.from({length:8},(_,i)=><ellipse key={i} cx={39+i*6} cy="40" rx="17" ry="28" fill={style.paper} stroke={i===7?accent:ink} strokeWidth={i===7?3:1}/>)}<ellipse cx="81" cy="40" rx="9" ry="17" stroke={ink}/>
    </g> : id === "editorial" ? <>
      <path d="M9 10H111M9 65H111M10 18H38" stroke={ink} strokeWidth=".7" />
      <circle cx="86" cy="35" r="22" fill={accent} className="motion-safe:animate-pulse" />
      <text x="8" y="52" className="font-serif text-[28px] italic" fill={ink}>{title}</text>
    </> : id === "signal" ? <>
      {Array.from({ length: 16 }, (_, i) => <rect key={i} x={8 + i * 6.6} y={48} width={4.5} height={6 + (i * 13) % 20} fill={accent} className="motion-safe:animate-pulse" style={{ animationDelay: `${-i * 110}ms`, animationDuration: "900ms" }} />)}
      <text x="7" y="36" fontSize="24" fontWeight="900" fill={ink}>{title}</text>
    </> : id === "ocean" ? <>
      <path d="M10 0V80M35 0V80M60 0V80M85 0V80M110 0V80M0 15H120M0 40H120M0 65H120" stroke={ink} opacity=".28" strokeWidth=".6" />
      <g style={{ transformOrigin: "84px 36px" }} className="motion-safe:animate-[spin_8s_linear_infinite]"><circle cx="84" cy="36" r="22" stroke={accent} strokeDasharray="4 3" /><path d="M84 14L103 47H65Z" stroke={ink} /></g>
      <text x="11" y="60" fontSize="15" fill={ink}>{title}</text>
    </> : id === "mono" ? <>
      <path d="M0 12H120M0 68H120" stroke={ink} opacity=".35" />
      <path d="M100 12H115L48 68H10Z" fill={accent} opacity=".5" className="motion-safe:animate-[pulse_5s_ease-in-out_infinite]" />
      <text x="60" y="47" fontSize="18" textAnchor="middle" letterSpacing="5" fill={ink}>{title}</text>
    </> : <>
      <g className="motion-safe:animate-[spin_12s_linear_infinite]" style={{ transformOrigin: "81px 40px" }}>
        {[0, 60, 120].map(angle => <ellipse key={angle} cx="81" cy="40" rx="32" ry="13" fill={accent} transform={`rotate(${angle} 81 40)`} />)}
      </g><text x="8" y="48" fontWeight="800" fontSize="23" fill={ink}>{title}</text>
    </>}
  </svg>;
}
