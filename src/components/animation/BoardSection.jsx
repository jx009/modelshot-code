import {ChevronDown} from "lucide-react";
import "./board-sections.css";

export default function BoardSection({icon: Icon, title, meta, open, className = "", children}) {
  return <details className="an-sheet" open={open}>
    <summary>
      <Icon size={16} aria-hidden/>
      <span className="an-sheet-label"><strong>{title}</strong>{meta && <span>{meta}</span>}</span>
      <ChevronDown className="an-sheet-arrow" size={16} aria-hidden/>
    </summary>
    <div className={`an-sheet-body ${className}`}>{children}</div>
  </details>;
}

export function BoardField({label, children}) {
  if (!children) return null;
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}
