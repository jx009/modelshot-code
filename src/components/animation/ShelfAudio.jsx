"use client";
import StudioAudio from "./StudioAudio";

// Keep shelf entries lazy. Peaks come from upload inspection, not a new decode.
export default function ShelfAudio({item, zh, onDuration}) {
  return <StudioAudio zh={zh} label={item.title || (zh?"我的音频":"Audio asset")} duration={item.duration} peaks={item.peaks}
    src={`/api/assets/${encodeURIComponent(item.id)}`} onLoadedMetadata={e=>{
      const n=e.currentTarget.duration;
      if (!item.duration && Number.isFinite(n) && n>0 && n<=1800) onDuration(n);
    }}/>;
}
