"use client";

import { useEffect, useState } from "react";
import { LoaderCircle, Save, Wrench } from "lucide-react";
import toast from "react-hot-toast";
import { Link } from "@/i18n/navigation";
import { useAdminReason } from "@/hooks/useAdminReason";

export default function StudioToolPricingPage() {
  const reasonPrompt = useAdminReason();
  const [data, setData] = useState(null);
  const [saving, setSaving] = useState(null);

  async function load() {
    const response = await fetch("/api/admin/studio-tools");
    if (!response.ok) throw new Error("LOAD_FAILED");
    setData(await response.json());
  }
  useEffect(() => { const timer = setTimeout(() => load().catch(() => toast.error("加载工具计费失败")), 0); return () => clearTimeout(timer); }, []);

  async function save(tool) {
    const approval = await reasonPrompt.ask();
    if (!approval) return;
    setSaving(tool.id);
    try {
      const response = await fetch("/api/admin/studio-tools", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "Idempotency-Key": approval.key },
        body: JSON.stringify({ toolId: tool.id, creditCost: Number(tool.creditCost), isEnabled: tool.isEnabled, routing: tool.routing, reason: approval.reason }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.code || "SAVE_FAILED");
      toast.success(`${tool.zh} 已更新`);
      await load();
    } catch (error) { toast.error(error.message || "保存失败"); }
    finally { setSaving(null); }
  }

  const update = (id, patch) => setData(current => ({ ...current, tools: current.tools.map(tool => tool.id === id ? { ...tool, ...patch } : tool) }));

  return (
    <div className="ac-page ac-settings">
      {reasonPrompt.dialog}
      <div className="ac-head"><div>
        <h1 className="text-base font-medium text-primary-text">工具配置</h1>
        <p className="text-xs text-secondary-text mt-1 leading-relaxed max-w-4xl">逐个设置工具的执行方式、模型和积分。生图模型由用户选择，大语言模型在后台统一调用。<Link href="/admin/providers?category=tool" className="text-primary">添加工具专用模型 →</Link> 分割预览暂不扣用户积分，上游费用由平台承担；确认工具处理成功后结算。图像模型若已启用分辨率计费，优先使用该模型的 1K / 2K / 4K 价格；未启用时使用本页基础积分。</p>
      </div>
      </div>
      {!data ? (
        <div className="flex items-center gap-2 text-secondary-text text-sm py-10">
          <LoaderCircle className="animate-spin" size={14} />
          加载工具配置…
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {data.tools.map(tool => {
            const modelTool = ["image", "split", "ocr", "upscale"].includes(tool.dependency);
            const updateRouting = patch => update(tool.id, { routing: { ...tool.routing, ...patch } });
            const channelSelect = (cap, value, onChange, placeholder) => <select value={value || ""} onChange={e => onChange(e.target.value || null)} className="w-full bg-bg-page border border-divider rounded-[10px] px-3 py-2 text-primary-text"><option value="">{placeholder}</option>{(data.channels[cap] || []).map(ch => <option key={ch.name} value={ch.name}>{ch.label} · {ch.kind}</option>)}</select>;
            return (
              <div key={tool.id} className={`ac-panel ac-tool border bg-bg-card ${tool.isEnabled ? "border-divider" : "border-divider/60 opacity-70"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex gap-2.5">
                    <span className="shrink-0 w-8 h-8 rounded-[9px] bg-primary-muted text-primary grid place-items-center">
                      <Wrench size={15} />
                    </span>
                    <div>
                      <h2 className="text-sm font-medium text-primary-text">{tool.zh}</h2>
                      <p className="text-xs text-secondary-text mt-0.5">{tool.dependency === "export" ? "按次计费，文件生成并保存后扣费。同版本 7 天内可重复下载，失败、取消及其他格式免费。设为 0 可免费导出。" : tool.dependency === "ocr" ? "独立视觉大模型 · 方舟 / OpenAI 兼容" : tool.dependency === "upscale" ? "火山智能视觉 · 图片超分 2×" : tool.dependency === "local" ? "纯代码处理 · 无需模型" : tool.dependency === "vision" ? "自动调用后台通用大语言模型" : tool.dependency === "image" ? "图像模型处理" : tool.dependency === "split" ? "拆分为独立 RGBA 图层" : "使用已部署的专用服务"}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`启用 ${tool.zh}`} aria-pressed={tool.isEnabled}
                    onClick={() => update(tool.id, { isEnabled: !tool.isEnabled })}
                    className={`relative w-10 h-5.5 rounded-full ${tool.isEnabled ? "bg-primary" : "bg-divider-strong"}`}
                  >
                    <span className={`absolute top-0.5 w-4.5 h-4.5 rounded-full bg-bg-page transition-transform ${tool.isEnabled ? "translate-x-[18px]" : "translate-x-0.5"}`} />
                  </button>
                </div>
                <div className="flex flex-col gap-3 mt-4">
                  <div className="flex items-end gap-3">
                    {tool.dependency === "image" ? <div className="flex-1 text-xs text-secondary-text py-2">模型基础积分 + 分辨率附加积分</div> : <label className="flex-1 text-xs text-secondary-text space-y-1">
                      <span>{tool.dependency === "vision" ? "积分在后台大语言模型中设置" : "单次处理积分"}</span>
                      <input
                        type="number"
                        min="0"
                        max="100000"
                        step="1"
                        disabled={tool.dependency === "vision"}
                        value={tool.creditCost}
                        onChange={event => update(tool.id, { creditCost: event.target.value })}
                        className="w-full bg-bg-page border border-divider rounded-[10px] px-3 py-2 text-primary-text"
                      />
                    </label>}
                    <button
                      onClick={() => save(tool)}
                      disabled={saving === tool.id || tool.creditCost === ""}
                      className="h-9 px-4 rounded-[10px] bg-primary text-primary-btn-text text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {saving === tool.id ? <LoaderCircle size={13} className="animate-spin" /> : <Save size={13} />}
                      保存
                    </button>
                  </div>
                  {modelTool && <label className="text-xs text-secondary-text space-y-1"><span>{tool.id === "move" ? "物体移动模型（完整场景编辑）" : "执行方式"}</span><select className="w-full bg-bg-page border border-divider rounded-[10px] px-3 py-2 text-primary-text" value={tool.routing.mode} onChange={e => updateRouting({ mode: e.target.value, channelName: null })}>{tool.dependency === "image" && <option value="inherit">沿用用户选择的生图模型</option>}<option value="dedicated">指定工具专用模型</option></select></label>}
                  {modelTool && tool.routing.mode === "dedicated" && <label className="text-xs text-secondary-text space-y-1"><span>专用模型</span>{channelSelect(tool.dependency, tool.routing.channelName, channelName => updateRouting({ channelName }), ["split", "ocr", "upscale"].includes(tool.dependency) ? "使用此用途的默认模型" : "请选择模型")}</label>}
                  {["ocr", "upscale"].includes(tool.dependency) && <>
                    <p className="text-xs text-secondary-text">{tool.dependency === "ocr" ? "只使用 OCR 用途的模型，不影响后台通用大语言模型。需要支持图片输入和 JSON 输出；文字位置由模型估算。" : "使用火山 CVProcess 图片超分接口，原生放大 2 倍。输入最大 5 MB，宽 50–2128、高 50–4064 像素，不会自动缩小原图。"} 成功后按本页积分扣费。</p>
                    {!data.channels[tool.dependency]?.length && <p className="text-xs text-warning">尚未配置已启用的{tool.dependency === "ocr" ? " OCR 模型" : "超分服务"}。</p>}
                    <Link href={`/admin/providers?category=tool&purpose=${tool.dependency}`} className="text-xs text-primary">配置{tool.dependency === "ocr" ? " OCR 专用模型" : "火山超分 AK/SK"} →</Link>
                  </>}
                  {tool.dependency === "image" && <p className="text-xs leading-5 text-secondary-text">图片工具按实际调用模型的基础积分 + 全站分辨率附加积分计费；此处固定积分仅用于 OCR、超分等独立工具。<Link href="/admin/resolution-pricing" className="text-primary">设置分辨率附加积分 →</Link></p>}
                  {tool.id === "move" && <p className="text-xs text-secondary-text">框选源区域并调整目标位置后，编辑模型一次生成完整场景，修补原位置并融合新位置的光影。支持阿里、火山或兼容图像编辑接口，不需要先调用物体分割。</p>}
                  {tool.dependency === "split" && <>
                    {!data.channels.split?.length && <div className="rounded-[10px] border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">尚未配置拆层模型。请在 <Link href="/admin/providers?category=tool" className="underline underline-offset-2">工具专用模型</Link> 中启用火山智能视觉 EntitySegment 或 Qwen 图层拆分。</div>}
                    <p className="text-xs text-secondary-text">可直接选择局部修改使用的火山 EntitySegment，无需重复填写 AK/SK。火山按识别结果自动拆成透明图层，保留可见内容，遮挡区域不会自动补全；Qwen 支持指定拆分层数。</p>
                  </>}
                  {tool.preview === "segment" && <>
                    <label className="text-xs text-secondary-text space-y-1"><span>物体分割模型（圈选时生成透明物体）</span><select className="w-full bg-bg-page border border-divider rounded-[10px] px-3 py-2 text-primary-text" value={tool.routing.segmentMode === "dedicated" ? (tool.routing.segmentChannelName || "") : "__default"} onChange={e => { const value = e.target.value; updateRouting(value === "__default" ? { segmentMode: "default", segmentChannelName: null } : { segmentMode: "dedicated", segmentChannelName: value }); }}><option value="__default">后台默认分割模型</option>{data.channels.segment?.map(ch => <option key={ch.name} value={ch.name}>{ch.label} · {ch.kind}</option>)}</select></label>
                    {!data.channels.segment?.length && <div className="rounded-[10px] border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">当前没有已启用的云端分割模型。请先在 <Link href="/admin/providers?category=tool" className="underline underline-offset-2">模型配置 → 工具专用模型</Link> 新增火山智能视觉 EntitySegment，填写 AK/SK 并启用。</div>}
                    <p className="text-xs text-secondary-text">圈选后使用分割模型提取完整物体；局部修改由工具绑定的图像编辑模型完成。</p>
                  </>}
                  {tool.dependency === "vision" && <Link href="/admin/providers?category=language" className="text-xs text-primary">配置后台大语言模型和每次积分 →</Link>}
                  {!["export", "image", "split", "vision", "local", "ocr", "upscale"].includes(tool.dependency) && <p className="text-xs text-secondary-text">{tool.dependency === "video" ? "当前接入火山视频服务，使用部署配置 ARK_VIDEO_MODEL。" : "当前由 tools 服务执行本地推理，使用已部署的模型。此工具尚未接入可切换的云端协议。"}</p>}

                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
