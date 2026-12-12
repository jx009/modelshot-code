"use client";

import { animationStyles } from "@/lib/video/animation-styles";

export default function AnimationStyles({ value, onChange, zh, styles = animationStyles, disabled = false }) {
  return <div className="flex gap-2 overflow-x-auto pb-2" role="radiogroup" aria-label={zh ? "视觉风格" : "Visual style"}>
    {[null, ...styles].map(style => <button key={style?.id || "auto"} type="button" disabled={disabled} role="radio" aria-checked={value === (style?.id || "")} onClick={() => onChange(style?.id || "")} className="w-32 shrink-0 rounded-xl border border-divider p-1 text-left text-xs text-secondary-text motion-safe:transition-colors aria-checked:border-primary aria-checked:text-primary">
      {style ? <span aria-hidden className="relative flex h-20 items-center overflow-hidden rounded-lg px-2" style={{ backgroundColor: style.paper, color: style.ink }}>
        <Swatch style={style} />
      </span> : <span className="grid h-20 place-items-center rounded-lg bg-primary-muted text-2xl text-primary">✧</span>}
      <span className="block px-1 py-2">{style ? (zh ? style.zh : style.en) : (zh ? "AI 自动选" : "Auto style")}</span>
    </button>)}
  </div>;
}

// Live, local motion studies. Each design has a meaningful static reduced-motion frame.
function Swatch({ style }) {
  const { id, title, accent, ink } = style;
  return <svg viewBox="0 0 120 80" className="absolute inset-0 h-full w-full" fill="none">
    {id === "editorial" ? <>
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
