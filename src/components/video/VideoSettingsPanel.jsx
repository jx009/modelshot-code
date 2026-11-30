"use client";

import RatioChips from "@/components/ui/RatioChips";
import SegmentedControl from "@/components/ui/SegmentedControl";
import RangeField from "@/components/ui/RangeField";
import VideoParameterFields from "./VideoParameterFields";

// 首页视频参数面板：比例（形状块）、分辨率（分段）、时长（滑杆）合成一块，
// 清晰度与声音、附加字段仍交给 VideoParameterFields，避免两处各写一套校验。
export default function VideoSettingsPanel({ caps, video, offer, onChange, onOpenWorkspace, disabled, zh }) {
  const text = (cn, en) => zh ? cn : en;
  const ratios = offer?.ratios || [], durations = offer?.durations || [];
  // 有些模型只给一档清晰度，也要把它显示出来，不能因为没得选就整行消失。
  const resolutions = offer?.resolutions?.length ? offer.resolutions : offer?.resolution ? [offer.resolution] : [];
  const durationIndex = Math.max(0, durations.indexOf(video.duration));
  const resolution = resolutions.includes(video.resolution) ? video.resolution : offer?.resolution || resolutions[0];
  return <>
    {ratios.length > 0 && <RatioChips label={text("比例", "Aspect ratio")} options={ratios} value={video.ratio} disabled={disabled} onChange={ratio => onChange({ ratio })} />}
    {resolutions.length > 0 && <SegmentedControl label={text("分辨率", "Resolution")} options={resolutions.map(item => ({ value: item, label: item }))} value={resolution} disabled={disabled || resolutions.length < 2} onChange={value => onChange({ resolution: value })} />}
    {durations.length > 0 && <RangeField label={text("时长", "Duration")} min={0} max={durations.length - 1} value={durationIndex} display={durations[durationIndex]} unit={text("秒", "s")} disabled={disabled} onChange={index => onChange({ duration: durations[index] })} />}
    <VideoParameterFields caps={caps} video={video} offer={offer} onChange={onChange} disabled={disabled} zh={zh} showModel={false} showTiming={false} showResolution={false} />
    <button type="button" className="cr-creation-secondary" disabled={disabled} onClick={onOpenWorkspace}>{text("打开视频工作台", "Open video workspace")}</button>
  </>;
}
