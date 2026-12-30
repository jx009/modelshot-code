"use client";

import Image from "next/image";
import { Check } from "lucide-react";
import { densities, illustrationStyles } from "@/lib/video/illustrations";
import { artCovers } from "./illustration-covers";
import "@/components/animation/style-picker.css";
import "./illustrations.css";

export function IllustrationStyles({ zh, value, onChange, disabled, gallery = false }) {
  const title = zh ? "插画风格" : "Art style";
  return <div className="lt-picker ia-picker" data-layout={gallery ? "gallery" : "illustration"}>
    <div className="lt-style-tools">
      <div className="lt-style-line">
        {gallery ? <h2>{title}<small>{illustrationStyles.length}</small></h2> : <strong>{title}</strong>}
      </div>
    </div>
    <div className="an-styles lt-style-grid" role="group" aria-label={title}>
      {illustrationStyles.map(([id, cn, en]) => {
        const selected = id === value;
        return <button key={id} type="button" disabled={disabled} aria-pressed={selected} onClick={() => onChange(id)}>
          <span className="lt-study">
            <Image unoptimized src={artCovers[id]} data-art={id} alt="" width={480} height={270} />
          </span>
          <span className="lt-study-label">{zh ? cn : en}{selected && <Check size={15} aria-hidden="true" />}</span>
        </button>;
      })}
    </div>
  </div>;
}

export function ArtSettings({ zh, value, edit, disabled, done }) {
  const densityTitle = zh ? "画面密度" : "Image frequency";
  const change = patch => edit({ illustration: { ...value, ...patch } });
  return <div className="ia-options">
    <div>
      <strong>{densityTitle}</strong>
      <div className="ia-density" role="group" aria-label={densityTitle}>
        {densities.map(([id, cn, en, seconds]) =>
          <button key={id} type="button" disabled={disabled} aria-pressed={id === value.density}
            onClick={() => change({ density: id })}>
            {zh ? cn : en}<small>{zh ? `约 ${seconds} 秒/幅` : `~${seconds}s/image`}</small>
          </button>)}
      </div>
    </div>
    <IllustrationStyles zh={zh} value={value.style} disabled={disabled} onChange={style => change({ style })} />
    <div className="ia-note">
      <span>{zh ? "审稿时确认生图预算，人物和场景参考图也计入张数。" : "Confirm your image budget at script review. Character and scene references count toward the total."}</span>
      {done && <button type="button" onClick={done}>{zh ? "完成" : "Done"}</button>}
    </div>
  </div>;
}
