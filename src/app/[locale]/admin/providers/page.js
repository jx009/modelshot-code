"use client";

import { cloneElement, useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, LoaderCircle, Plus, Search, X, Zap } from "lucide-react";
import toast from "react-hot-toast";
import { useAdminReason } from "@/hooks/useAdminReason";
import { CHANNEL_PRESETS, channelScope, channelCapability } from "@/lib/studio/model-channels";
import { api } from "@/lib/client-api";
import { DOUBAO_TTS, doubaoPreset } from "@/lib/studio/doubao-speech";
import { SpeechChecks, SpeechFields } from "./_SpeechFields";
import { validAnimationPricing } from "@/lib/studio/animation-channels";
import { AnimationChannelFields, AnimationSettingsFields } from "./_AnimationChannelFields";
import { VIDEO_KINDS, VIDEO_PROTOCOLS, VIDEO_DURATIONS, videoModelOptions } from "@/lib/video/model-protocols";
import { GPTBEST_VIDEO_APIS, gptBestApi, validVideoParameters } from "@/lib/video/gptbest-catalog";

import { videoVariantsSchema, videoFieldChoicesSchema } from "@/lib/video/variants";
import { RESOLUTIONS } from "@/lib/video/pricing";

const SAVE_ERRORS = {
  VOICE_PROBE_REQUIRED:"请先停用并保存配置，逐个合成和试听音色，确认合格后才能上架。",
  VOICE_PROVIDER_REJECTED:"语音服务拒绝请求，请核对协议、授权、模型与音色。",
  VOICE_RESULT_INVALID:"没有取得可解码的完整 MP3。",
  VOICE_RESULT_TOO_LARGE:"返回的样音超过体积限制，请核对通道配置。",
  SPEECH_QUOTA:"当前语音通道今日额度不足。",
  SPEECH_BUSY:"当前语音通道繁忙，请稍后再试。",
  VOICE_NOT_CONFIGURED:"请核对语音服务地址、模型和凭据。",
  PROVIDER_CONFIGURATION_CHANGED:"配置已改变，请重新加载后再试。",
  ANIMATION_VOICE_INVALID: "样音未通过音频检查，请检查音色和媒体检测服务。",
  VOICE_UNSUPPORTED:"请核对当前版本的音色 ID，默认音色必须勾选上架。",
  VOICE_SWITCH_FIRST:"更改会使当前旁白不可用。请先切换至已审核的通道，或明确停用当前通道。",
  SPEECH_SAMPLE_UNAVAILABLE:"默认样音不可读取，请重新生成并听审后再指定。",
  INVALID_INPUT: "提交的内容没有通过校验，未保存。请检查填写的数值后重试。",
  ADMIN_SCOPE_DENIED: "当前账号不是 ROOT，不能修改模型配置。",
  PROVIDER_CAPABILITY_UNSUPPORTED: "这个协议不支持所选用途或参数，未保存。",
  IDEMPOTENCY_CONFLICT: "上一次提交的内容与本次不同，请刷新页面后重试。",
};
const providerError = error => ["PROVIDER_BASE_URL_INVALID", "PROVIDER_PROXY_NOT_ALLOWED"].includes(error?.message)
  ? "模型接口地址格式不正确：请填写完整的 http:// 或 https:// 地址，可包含端口和路径，不要附带用户名、密码、查询参数或 #。"
  : SAVE_ERRORS[error?.message] || error?.message;

const emptyChannel = { scope: "public", kind: "openai", studioCapability: "image", imageMode: "both", displayName: "", model: "", apiKey: "", accessKeyId: "", secretAccessKey: "", baseURL: "", creditCost: 18, costPerImage: 0.08 };
const PURPOSE_LABELS = { image: "图像编辑", segment: "物体分割", split: "图层拆分", ocr: "OCR 文字识别", upscale: "图片超分" };
const providerCategory = provider => ["video", "voice", "animation"].includes(channelCapability(provider, provider.config)) ? channelCapability(provider, provider.config) : channelScope(provider, provider.config);
const videoSettings = (kind, options) => ({ videoDurations: options.durations, videoInputMode: options.inputMode, videoParamMode: options.paramMode || "text",
  // 只提交填了模型 ID 的档位：空值会让校验失败，未填的档位本就不该出现。
  ...(() => { const filled = Object.fromEntries(Object.entries(options.resolutionModels || {}).filter(([, model]) => typeof model === "string" && model.trim())); return Object.keys(filled).length ? { videoResolutionModels: filled } : {}; })(),
  ...(kind === "gptbest" ? { videoApi: options.api, videoParameters: options.parameters, videoVariants: options.variants || [], videoFieldChoices: options.fieldChoices || {} } : {}),
  ...(kind === "zzshu" ? { videoReferenceMode: options.referenceMode || "reference_images" } : {}) });
function dedicatedPreset(purpose, protocol="volc3") {
  if (purpose==="voice") {
    const {label,baseURL,model}=DOUBAO_TTS[protocol];
    return {...emptyChannel,scope:"tool",studioCapability:"voice",displayName:label,model,baseURL,
      creditCost:1,costPerImage:0,voiceOptions:doubaoPreset(protocol)};
  }
  const { label, ...settings } = CHANNEL_PRESETS.find(p => p.studioCapability === purpose);
  return { ...emptyChannel, ...settings, displayName: label };
}

export default function AdminProviders() {
  const reasonPrompt = useAdminReason();
  const [filter, setFilter] = useState("");
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const loadController = useRef(null), mounted = useRef(false);
  const [savingId, setSavingId] = useState(null);
  const [testingId, setTestingId] = useState(null);
  const [testResult, setTestResult] = useState({});
  const [category, setCategory] = useState("public");
  const [adding, setAdding] = useState(false);
  const [channel, setChannel] = useState(emptyChannel);

  const load = useCallback(async () => {
    if (!mounted.current) return;
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    setLoading(true); setLoadError("");
    try {
      const data = await api("/api/admin/providers", { signal: controller.signal, timeoutMs: 15000 });
      if (!Array.isArray(data)) throw new Error("INVALID_PROVIDER_RESPONSE");
      if (!controller.signal.aborted && mounted.current) setProviders(data);
    } catch (error) {
      if (!controller.signal.aborted && mounted.current) setLoadError(error.code === "REQUEST_TIMEOUT" ? "读取模型配置超时，请重试。" : "加载模型配置失败，请重试。");
    } finally { if (!controller.signal.aborted && mounted.current) setLoading(false); }
  }, []);
  useEffect(() => {
    mounted.current = true;
    const timer = setTimeout(() => {
      const requested = new URLSearchParams(window.location.search).get("category");
      if (["public", "video", "voice", "animation", "language", "tool"].includes(requested)) setCategory(requested);
      load();
      const purpose = new URLSearchParams(window.location.search).get("purpose");
      if (Object.hasOwn(DOUBAO_TTS,purpose)) { setCategory("voice"); setChannel(dedicatedPreset("voice",purpose)); setAdding(true); }
      if (["ocr", "upscale"].includes(purpose)) { setCategory("tool"); setChannel(dedicatedPreset(purpose)); setAdding(true); }
    }, 0);
    return () => { mounted.current = false; clearTimeout(timer); loadController.current?.abort(); };
  }, [load]);

  const patch = async (id, data, note) => {
    const approval = await reasonPrompt.ask();
    if (!approval) return;
    setSavingId(id);
    try {
      const res = await fetch("/api/admin/providers", { method: "PATCH", headers: { "Content-Type": "application/json", "Idempotency-Key": approval.key }, body: JSON.stringify({ id, ...data, reason: approval.reason }) });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.code || "SAVE_FAILED");
      toast.success(note || "配置已保存"); await load();
    } catch (error) { toast.error(providerError(error) || "保存失败"); }
    finally { setSavingId(null); }
  };

  const create = async event => {
    event.preventDefault();
    if (channel.kind === "gptbest" && (!validVideoParameters(channel.videoParameters || {}) || !videoVariantsSchema.safeParse(channel.videoVariants || []).success || !videoFieldChoicesSchema.safeParse(channel.videoFieldChoices || {}).success)) { toast.error("附加参数必须是有效的 JSON 对象，不能包含密钥。"); return; }
    const approval = await reasonPrompt.ask();
    if (!approval) return;
    setSavingId("new");
    try {
      const res = await fetch("/api/admin/providers", { method: "PUT", headers: { "Content-Type": "application/json", "Idempotency-Key": approval.key }, body: JSON.stringify({ ...channel, creditCost: Number(channel.creditCost), costPerImage: Number(channel.costPerImage), reason: approval.reason }) });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.code || "CREATE_FAILED");
      setChannel(emptyChannel); setAdding(false); setFilter(""); toast.success("模型已添加"); await load();
    } catch (error) { toast.error(providerError(error) || "新增失败"); }
    finally { setSavingId(null); }
  };

  const probe = async (provider, voice, sample, replace) => {
    const approval=await reasonPrompt.ask();
    if (!approval) return;
    setSavingId(provider.id);
    try {
      await api("/api/admin/providers/speech",{method:"POST",key:approval.key,timeoutMs:210000,body:{id:provider.id,voice,sample,replace,revision:provider.updatedAt,reason:approval.reason}});
      toast.success(sample ? (provider.isActive?"新版样音已替换":"音色已确认") : "新版样音已生成，请完整试听后验收");
      await load();
    } catch(error) { toast.error(SAVE_ERRORS[error.code] || "试音未通过，请核对语音通道和媒体检测服务。"); }
    finally {setSavingId(null);}
  };
  const testConnection = async (id, mode = "image") => {
    const key = `${id}:${mode}`; setTestingId(key); setTestResult(value => ({ ...value, [key]: null }));
    try {
      const res = await fetch("/api/admin/providers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, mode }) });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      setTestResult(value => ({ ...value, [key]: data }));
      if (data.ok) toast.success(`连接测试通过：${data.durationMs}ms`);
      else toast.error(data.error || data.code || "测试失败");
    } catch { toast.error("测试请求失败"); }
    finally { setTestingId(null); }
  };

  if (loading) return <div role="status" className="flex items-center gap-2 text-secondary-text text-sm py-10"><LoaderCircle className="animate-spin" size={14} />加载模型配置…</div>;
  if (loadError) return <div role="alert" className="space-y-3 py-10"><p>{loadError}</p><button type="button" className="px-4 py-2 rounded-[10px] border border-divider" onClick={load}>重新加载模型配置</button></div>;

  const available = providers.filter(provider => providerCategory(provider) === category &&
    (!["gemini", "fashn"].includes(provider.kind) || provider.config.hasKey));
  const term = filter.trim().toLowerCase();
  const matches = new Set(available.filter(p => [p.displayName, p.kind, p.config.model].some(
    value => String(value || "").toLowerCase().includes(term)
  )));
  return <div className="ac-page ac-settings ac-providers">
    {reasonPrompt.dialog}
    <div className="ac-head">
      <div><h1 className="text-base font-medium text-primary-text">模型配置</h1><p className="text-xs text-secondary-text mt-1 leading-relaxed max-w-4xl">管理模型、调用优先级与积分。测试连接会产生上游费用。</p></div>
      <button className="ac-btn ac-primary" onClick={() => { setChannel(["video", "voice", "animation"].includes(category) ? dedicatedPreset(category) : { ...emptyChannel, scope: category, studioCapability: category === "language" ? "language" : "image", creditCost: category === "language" ? 1 : 18 }); setAdding(true); }}><Plus size={14} />新增模型</button>
    </div>

    <div className="ac-tabs" role="tablist" aria-label="模型分类">{[["public", "生图模型"], ["video", "视频模型"], ["voice", "语音模型"], ["animation", "动画模型（SVG / HTML）"], ["language", "后台大语言模型"], ["tool", "工具专用模型"]].map(([id, label]) => <button key={id} role="tab" aria-selected={category === id} onClick={() => { setCategory(id); setAdding(false); setFilter(""); }}>{label}</button>)}</div>
    <p className="ac-note ac-intro">{category === "animation" ? "HTML 视频与 SVG 动画由支持工具调用的大语言模型以 Agent 方式生成，每次模型调用后按实际 token 扣积分。填写 OpenAI 兼容接口的 Base URL、API Key 和模型名，并填写未缓存输入、缓存输入、输出的美元单价（每百万 Token）。按本模型的结算汇率和倍率折算积分。" : category === "voice" ? "豆包语音 3.0 和 2.0 分别配置。保存后逐个试听并审核，再到「视频旁白与音色」指定唯一线上通道。启用不等于已指定。" : category === "video" ? "支持 GPT-Best 视频接口、吱吱鼠 Videos JSON、第三方 OpenAI Videos、方舟 / Seedance、百炼 / 万相兼容协议。按供应商文档选择协议，填写自定义 Base URL、API Key 和实际模型名；同一家供应商可配置多个模型。仅 Chat Completions 兼容不代表视频接口兼容。" : category === "public" ? "图片工作台、海报配图与演示文稿配图共用这里的生图模型。" : category === "language" ? "后台通用大语言模型负责规划和反推提示词。OCR 在工具专用模型中独立配置，不会替换这里的通用模型。" : "按用途独立配置图像编辑、物体分割、图层拆分、OCR 和超分；再进入“工具配置”选择对应模型与单次积分。OCR 支持火山方舟或 OpenAI 兼容接口，超分使用火山 AK/SK。"}</p>
    {category === "tool" && <div className="flex flex-wrap gap-2">{["ocr", "upscale"].map(purpose => <button key={purpose} type="button" className="h-9 px-4 rounded-[10px] border border-divider text-primary-text text-xs inline-flex items-center gap-1.5" onClick={() => { setChannel(dedicatedPreset(purpose)); setAdding(true); }}><Plus size={14} />新增{PURPOSE_LABELS[purpose]}配置</button>)}</div>}
    {adding && <form onSubmit={create} className="rounded-[16px] border border-primary/50 bg-primary-muted/20 p-5 space-y-4">
      <div className="flex items-center justify-between"><div><h2 className="text-sm font-medium text-primary-text">新增模型</h2><p className="text-xs text-secondary-text mt-1">凭据、地址和实际模型名只在服务端使用。</p></div><button type="button" className="text-secondary-text" onClick={() => setAdding(false)}><X size={16} /></button></div>
      {category!=="voice" && <Field label="复用已有连接（可选）"><select value={channel.reuseConnectionFrom || ""} onChange={e => { const row = providers.find(item => item.id === e.target.value); setChannel(value => ({ ...value, reuseConnectionFrom: e.target.value || undefined, ...(row ? { kind: row.kind, baseURL: row.config.baseURL, model: "", displayName: value.displayName || row.displayName } : {}) })); }}><option value="">不复制 · 单独填写 Base URL 与密钥</option>{providers.filter(row => row.config.hasKey || row.config.hasAccessKey).map(row => <option key={row.id} value={row.id}>{row.displayName} · {row.kind}{row.config.baseURL ? ` · ${row.config.baseURL}` : ""}</option>)}</select></Field>}
      {channel.reuseConnectionFrom && <p className="text-xs text-secondary-text">已复用所选通道的 Base URL 与密钥，下面只需填写显示名称、新的模型名和积分；另填 Base URL 或密钥时以新填的为准。</p>}
      {!["language", "voice", "animation"].includes(category) && <Field label="配置预设"><select defaultValue="" onChange={e => { const preset = CHANNEL_PRESETS[Number(e.target.value)]; if (preset) { const { label, ...settings } = preset; setChannel(value => ({ ...emptyChannel, ...settings, scope: category === "video" ? "public" : category, displayName: label, reuseConnectionFrom: value.reuseConnectionFrom })); } }}><option value="" disabled>选择供应商</option>{CHANNEL_PRESETS.map((preset, index) => (category !== "tool" || preset.kind !== "minimax") && (category === "video" ? preset.studioCapability === "video" : preset.studioCapability !== "video" && (category === "tool" || preset.studioCapability === "image" && preset.imageMode !== "edit")) && <option key={preset.label} value={index}>{preset.label}</option>)}</select></Field>}
      {category === "voice" ? <VoiceChannelFields channel={channel} setChannel={setChannel} /> : category === "animation" ? <AnimationChannelFields channel={channel} setChannel={setChannel} /> : <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {category === "tool" && <Field label="用途"><select value={channel.studioCapability} onChange={e => {
          const purpose = e.target.value;
          if (["ocr", "upscale"].includes(purpose)) setChannel(dedicatedPreset(purpose));
          else setChannel({ ...emptyChannel, scope: "tool", studioCapability: purpose, ...(purpose === "segment" ? { kind: "volc-visual", model: "entity_seg", baseURL: "https://visual.volcengineapi.com" } : purpose === "split" ? { kind: "fal", model: "fal-ai/qwen-image-layered", baseURL: "https://fal.run" } : {}) });
        }}>{Object.entries(PURPOSE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></Field>}
        {category === "video" ? <Field label="视频接口协议"><select value={channel.kind} onChange={event => { const kind = event.target.value; setChannel(value => ({ ...value, kind, baseURL: VIDEO_PROTOCOLS[kind].baseURL, videoReferenceMode: undefined, ...videoSettings(kind, videoModelOptions(kind)) })); }}>{VIDEO_KINDS.map(kind => <option key={kind} value={kind}>{VIDEO_PROTOCOLS[kind].label}</option>)}</select></Field> : <Field label="协议类型"><select disabled={channel.studioCapability === "upscale"} value={channel.kind} onChange={e => setChannel(value => ({ ...value, kind: e.target.value, imageMode: e.target.value === "minimax" ? "generate" : "both", studioCapability: value.studioCapability === "ocr" ? "ocr" : category === "language" ? "language" : ["fal", "volc-visual"].includes(e.target.value) ? "segment" : "image", model: e.target.value === "volc-visual" ? "entity_seg" : e.target.value === "minimax" ? "image-01" : "", baseURL: e.target.value === "dashscope" ? "https://dashscope.aliyuncs.com" : e.target.value === "volcengine" ? "https://ark.cn-beijing.volces.com/api/v3" : e.target.value === "minimax" ? "https://api.minimax.cn/v1" : e.target.value === "gemini" ? "https://y.junlistudio.com" : e.target.value === "volc-visual" ? "https://visual.volcengineapi.com" : e.target.value === "fal" ? "https://fal.run" : value.studioCapability === "ocr" ? "https://api.openai.com/v1" : "" }))}><option value="openai">OpenAI 兼容</option><option value="gemini">Gemini 协议</option>{channel.studioCapability !== "ocr" && <option value="dashscope">阿里百炼</option>}<option value="volcengine">火山方舟</option>{category === "public" && <option value="minimax">MiniMax 文生图</option>}{category === "tool" && channel.studioCapability !== "ocr" && <><option value="volc-visual">火山智能视觉</option><option value="fal">fal 托管推理</option></>}</select></Field>}
        <Field label="显示名称"><input required value={channel.displayName} maxLength={100} onChange={e => setChannel(value => ({ ...value, displayName: e.target.value }))} placeholder="例如：来塔绘梦 Pro" /></Field>
        <Field label={channel.studioCapability === "upscale" ? "超分算法（固定）" : channel.studioCapability === "ocr" ? "OCR 视觉模型 ID / Endpoint ID" : "模型名 / 火山 Endpoint ID"}><input required readOnly={channel.kind === "volc-visual"} value={channel.model} maxLength={128} onChange={e => setChannel(value => ({ ...value, model: e.target.value }))} placeholder={channel.studioCapability === "video" ? "供应商提供的实际视频模型 ID" : channel.studioCapability === "ocr" ? "填写支持读图的模型名或 Endpoint ID" : "例如：gpt-image-2"} /></Field>
        {channel.kind === "fal" && <Field label="专用服务"><select value={channel.studioCapability} onChange={e => setChannel(value => ({ ...value, studioCapability: e.target.value }))}><option value="segment">物体分割</option><option value="split">图层拆分</option></select></Field>}
        {channel.kind === "volc-visual" ? <><Field label="Access Key ID (AK)"><input required={!channel.reuseConnectionFrom} type="password" autoComplete="off" value={channel.accessKeyId} onChange={e => setChannel(value => ({ ...value, accessKeyId: e.target.value }))} placeholder={channel.reuseConnectionFrom ? "复用已有连接" : ""} /></Field><Field label="Secret Access Key (SK)"><input required={!channel.reuseConnectionFrom} type="password" autoComplete="off" value={channel.secretAccessKey} onChange={e => setChannel(value => ({ ...value, secretAccessKey: e.target.value }))} placeholder={channel.reuseConnectionFrom ? "复用已有连接" : ""} /></Field></> : <Field label="API Key"><input required={!channel.reuseConnectionFrom} type="password" value={channel.apiKey} maxLength={4096} onChange={e => setChannel(value => ({ ...value, apiKey: e.target.value }))} placeholder={channel.reuseConnectionFrom ? "复用已有连接" : "sk-…"} /></Field>}
        <Field label="Base URL"><input type="url" value={channel.baseURL} maxLength={500} onChange={e => setChannel(value => ({ ...value, baseURL: e.target.value }))} placeholder="支持 HTTP / HTTPS，留空使用官方地址" /></Field>
        <Field label="每次模型请求积分"><input disabled={["ocr", "upscale"].includes(channel.studioCapability)} type="number" min="0" max="100000" step="1" value={channel.creditCost} onChange={e => setChannel(value => ({ ...value, creditCost: e.target.value }))} /></Field>
      </div>}
      {channel.kind === "minimax" && <MiniMaxNotice />}
      {["ocr", "upscale"].includes(channel.studioCapability) && <p className="text-xs text-secondary-text">{channel.studioCapability === "ocr" ? "支持火山方舟和 OpenAI 兼容 Chat Completions 接口。填写支持图片输入、JSON 输出的模型；兼容服务的 Base URL 填写 API 前缀（通常以 /v1 结尾）。此配置只用于 OCR。" : "原生 2× 超分 · CVProcess · cn-north-1。需开通图片超分权限，AK/SK 与方舟 API Key 不通用。"} 用户积分请在“工具配置”中设置。</p>}
      <button disabled={savingId === "new"} className="h-9 px-4 rounded-[10px] bg-primary text-primary-btn-text text-xs font-medium inline-flex items-center gap-1.5">{savingId === "new" && <LoaderCircle size={12} className="animate-spin" />}保存新模型</button>
      {category === "video" && <VideoSecondPricing key={channel.videoPricing ? "tiered" : "empty"} value={channel.videoPricing || {}} onChange={videoPricing => setChannel(current => ({ ...current, videoPricing }))} />}
      {category === "video" && <VideoOptions kind={channel.kind} value={videoModelOptions(channel.kind, channel)} onChange={options => setChannel(current => ({ ...current, ...videoSettings(current.kind, options) }))} />}
    </form>}

    <div className="ac-row">
      <label className="ac-search"><Search size={15} aria-hidden />
        <input type="search" aria-label="查找模型" placeholder="搜索名称、模型 ID 或服务商" value={filter} onChange={e => setFilter(e.target.value)} />
      </label>
      <span className="ac-note">显示 {matches.size} / {available.length} 个模型</span>
    </div>
    {!matches.size && <div className="ac-empty">{available.length ? "没有匹配的模型" : "此分类暂无模型"}</div>}
    {available.map(provider => (
      <div key={JSON.stringify(provider)} hidden={!matches.has(provider)}>
        <ProviderCard provider={provider} saving={savingId === provider.id} testingId={testingId} testResult={testResult} onPatch={patch} onTest={testConnection} probe={probe} />
      </div>
    ))}
  </div>;
}

function Field({ label, children }) {
  return <label className="block text-xs text-secondary-text space-y-1"><span>{label}</span>{cloneElement(children, { className: `w-full bg-bg-page border border-divider rounded-[10px] px-3 py-2 text-xs text-primary-text focus:outline-none focus:border-primary/50 ${children.props.className || ""}` })}</label>;
}

function VideoOptions({ kind, value, onChange }) {
  const durations = kind === "openai" ? VIDEO_PROTOCOLS.openai.durations : VIDEO_DURATIONS;
  return <div className="space-y-3">
    {kind === "gptbest" && <><Field label="GPT-Best 视频接口"><select value={value.api} onChange={event => onChange({ ...value, api: event.target.value, durations: gptBestApi(event.target.value).durations || [5, 10], parameters: {}, variants: [], fieldChoices: {} })}>{GPTBEST_VIDEO_APIS.map(api => <option key={api.id} value={api.id}>{api.label}</option>)}</select></Field><VideoParameterEditor key={value.api} value={value.parameters} onChange={parameters => onChange({ ...value, parameters })} /><VideoParameterEditor key={`${value.api}-variants`} label="已核实规格与积分（JSON 数组）" value={value.variants || []} fallback={[]} validate={value => videoVariantsSchema.safeParse(value).success} onChange={variants => onChange({ ...value, variants })} /><VideoParameterEditor key={`${value.api}-presets`} label="模板选项（字段名 → label/value 数组）" value={value.fieldChoices || {}} validate={value => videoFieldChoicesSchema.safeParse(value).success} onChange={fieldChoices => onChange({ ...value, fieldChoices })} /><p className="text-xs text-secondary-text">Base URL 填账号实际调用域名，不要填 Apifox 文档地址；路径由所选接口决定。分辨率、音效、模板等附加配置按该模型文档填写。文生 / 图生能力与允许时长请逐个模型设置。</p></>}
    <Field label="视频输入能力"><select value={value.inputMode} onChange={event => onChange({ ...value, inputMode: event.target.value })}><option value="text">文生视频 · 不接受参考图</option><option value="image">图生视频 · 必须提供图片</option><option value="both">文生 / 图生均支持</option></select></Field>
    <Field label="参数传递方式"><select value={value.paramMode || "text"} onChange={event => onChange({ ...value, paramMode: event.target.value })}><option value="text">文字命令 · 方舟原生（--duration / --ratio 后缀）</option><option value="body">请求体字段 · 兼容网关</option></select></Field>
    <fieldset className="space-y-2 text-xs text-secondary-text"><legend><label><input type="checkbox" checked={Boolean(value.resolutionModels)} onChange={event => onChange({ ...value, resolutionModels: event.target.checked ? { "480p": value.model || "", "720p": "" } : undefined })} /> 分辨率即模型名（一个平台把每个清晰度做成独立模型）</label></legend>
      {value.resolutionModels && <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{["480p", "720p", "1080p", "4K"].map(tier => <Field key={tier} label={`${tier} 模型 ID`}><input value={value.resolutionModels[tier] || ""} placeholder="如 sd-2.5-720" onChange={event => onChange({ ...value, resolutionModels: { ...value.resolutionModels, [tier]: event.target.value.trim() } })} /></Field>)}</div>}
      {value.resolutionModels && <p>勾选后用户只看到一个模型，可自行选择清晰度；填了模型 ID 的档位才会出现在选择器里。同一通道的地址与密钥共用，按秒价格表仍按清晰度分档填写，未填的档位不提供选择。</p>}
    </fieldset>
    {kind === "iagent" && <p className="text-xs text-secondary-text">iAgent 异步接口：清晰度写在模型名里（如 sd-2.5-720），画幅只支持横屏 16:9 与竖屏 9:16。按秒价格表只需填该模型对应的那一档，其余留空。</p>}
    {kind === "zzshu" && <><Field label="图片用途（按模型选择）"><select value={value.referenceMode} onChange={event => onChange({ ...value, referenceMode: event.target.value })}><option value="reference_images">参考图 · 参考 / 30图版模型</option><option value="first_frame">首帧 · 首尾帧模型</option></select></Field><p className="text-xs text-secondary-text">模型 ID 原样填写“可用渠道”中的名称。分辨率由模型名决定；默认 5 秒，其他时长请按模型说明勾选。支持文生、多图和视频 / 音频参考；首帧模式最多两张，按首帧、尾帧顺序传入。素材通过一小时有效的临时链接提供。</p></>}
    <fieldset className="flex flex-wrap items-center gap-3 text-xs text-secondary-text"><legend>允许时长（按供应商模型文档勾选）</legend>{durations.map(duration => <label key={duration}><input type="checkbox" checked={value.durations.includes(duration)} disabled={value.durations.length === 1 && value.durations.includes(duration)} onChange={event => onChange({ ...value, durations: event.target.checked ? [...value.durations, duration].sort((first, second) => first - second) : value.durations.filter(item => item !== duration) })} /> {duration} 秒</label>)}</fieldset>
    <p className="text-xs text-secondary-text">请填写视频 API 前缀，不是聊天接口地址。吱吱鼠使用 JSON，标准 OpenAI Videos 使用表单，两者都请求 /videos（通常前缀为 /v1）。方舟使用 /contents/generations/tasks，百炼使用 /services/aigc/video-generation/video-synthesis。请按供应商文档选择对应协议。</p>
  </div>;
}

// 按秒 + 分辨率计费：费用 = 每秒积分 × 时长，每秒积分可按清晰度单独设置。
// 官方口径是 Token 单价 × 用量，用量由分辨率与帧数决定，所以不同清晰度必须分开定价。
function VideoSecondPricing({ value, onChange }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(RESOLUTIONS.map(resolution => [resolution, value.creditPerSecondByResolution?.[resolution] ?? ""])));
  const save = () => {
    const tiers = Object.fromEntries(Object.entries(draft).filter(([, price]) => price !== "").map(([resolution, price]) => [resolution, Number(price)]));
    const { creditPerSecond: _flat, creditPerSecondByResolution: _tiers, ...rest } = value;
    onChange(Object.keys(tiers).length ? { ...rest, creditPerSecondByResolution: tiers } : rest);
  };
  return <fieldset className="rounded-[12px] border border-divider p-4 space-y-3">
    <legend className="px-1 text-xs text-secondary-text">按秒计费（费用 = 每秒积分 × 视频时长）</legend>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {RESOLUTIONS.map(resolution => <Field key={resolution} label={resolution}>
        <input aria-label={`${resolution} 每秒积分`} type="number" min="0" step="1" value={draft[resolution]} placeholder="不启用" onChange={event => setDraft(current => ({ ...current, [resolution]: event.target.value }))} />
      </Field>)}
    </div>
    <p className="text-xs text-secondary-text">按清晰度填写每秒积分；留空的清晰度不会提供给用户选择。保存后立即按新价格报价与扣费。</p>
    <button type="button" onClick={save} className="h-9 px-4 rounded-[10px] border border-divider text-primary-text text-xs font-medium">保存按秒价格</button>
  </fieldset>;
}

function VideoParameterEditor({ value, onChange, label = "模型附加参数（JSON，可选）", fallback = {}, validate = validVideoParameters }) {
  const [draft, setDraft] = useState(() => typeof value === "string" ? value : JSON.stringify(value || fallback, null, 2));
  const [invalid, setInvalid] = useState(false);
  return <><Field label={label}><textarea rows={5} value={draft} onChange={event => {
    const text = event.target.value; setDraft(text);
    try { const parsed = JSON.parse(text || JSON.stringify(fallback)); const valid = validate(parsed); setInvalid(!valid); onChange(valid ? parsed : text); }
    catch { setInvalid(true); onChange(text); }
  }} /></Field>{invalid && <p role="alert" className="text-xs text-danger">请输入符合本项结构的 JSON，不要包含 API Key、认证头或密钥。</p>}</>;
}

function ProviderCard({ provider: p, saving, testingId, testResult, onPatch, onTest, probe }) {
  const [expanded, setExpanded] = useState(true);
  const [apiKey, setApiKey] = useState("");
  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [displayName, setDisplayName] = useState(p.displayName);
  const [baseURL, setBaseURL] = useState(p.config.baseURL || "");
  const [model, setModel] = useState(p.config.model || "");
  const scope = channelScope(p, p.config);
  const [selectedScope, setSelectedScope] = useState(scope);
  const [selectedCapability, setSelectedCapability] = useState(channelCapability(p, p.config));
  const [videoKind, setVideoKind] = useState(p.kind);
  const [videoOptions, setVideoOptions] = useState(() => videoModelOptions(p.kind, p.config));
  const [creditCost, setCreditCost] = useState(p.creditCost);
  const voiceListRef = useRef(null);
  const [voiceOptions,setVoiceOptions] = useState(p.config.voiceOptions || {voices:[]});
  const [animation, setAnimation] = useState(() => ({ animationStyles: p.config.animationStyles, animationStreaming: p.config.animationStreaming, animationApiFormat: p.config.animationApiFormat, animationReasoningEffort: p.config.animationReasoningEffort, animationPexels: p.config.animationPexels, animationSupportsWebSearch: p.config.animationSupportsWebSearch, animationSupportsVision: p.config.animationSupportsVision, animationReviewFrames: p.config.animationReviewFrames, animationPricing: p.config.animationPricing, animationMaxOutputTokens: p.config.animationMaxOutputTokens, animationLimitOutput: p.config.animationLimitOutput, animationMinBalance: p.config.animationMinBalance }));
  const [costPerImage, setCost] = useState(p.costPerImage);
  const testMode = scope === "language" ? "planner" : "image", imageTest = testResult[`${p.id}:${testMode}`];
  const save = () => {
    if (selectedCapability==="voice" && !voiceListRef.current?.reportValidity()) return;
    if (selectedCapability==="voice" && (p.config.voiceOptions?.protocol || "compatible")!==(voiceOptions.protocol || "compatible") && !apiKey.trim()) {
      toast.error("切换语音协议需要重新填写豆包语音 API Key。"); return;
    }
    if (selectedCapability === "animation" && (!Number.isInteger(animation.animationMinBalance) || !validAnimationPricing(animation.animationPricing))) {
      toast.error("请检查余额门槛、美元单价、汇率和倍率。价格和倍率可为 0，汇率须大于 0，最多 4 位小数。"); return;
    }
    if (videoKind === "gptbest" && (!validVideoParameters(videoOptions?.parameters || {}) || !videoVariantsSchema.safeParse(videoOptions?.variants || []).success || !videoFieldChoicesSchema.safeParse(videoOptions?.fieldChoices || {}).success)) { toast.error("模型附加参数无效，请检查 JSON。"); return; } onPatch(p.id, { displayName: displayName.trim(), creditCost: Number(creditCost), costPerImage: Number(costPerImage), ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}), ...(accessKeyId.trim() ? { accessKeyId: accessKeyId.trim() } : {}), ...(secretAccessKey.trim() ? { secretAccessKey: secretAccessKey.trim() } : {}), baseURL, model, scope: selectedScope, studioCapability: selectedCapability, ...(selectedCapability === "video" && videoOptions ? { kind: videoKind, ...videoSettings(videoKind, videoOptions) } : {}), ...(selectedCapability === "voice" ? {voiceOptions,speechRevision:p.updatedAt} : {}), ...(selectedCapability === "animation" ? animation : {}), ...(selectedScope === "language" ? { isPlanner: true } : p.isPlanner ? { isPlanner: false } : {}) }, "模型配置已保存"); setAnimation(value => ({ ...value, pexelsKey: "" })); setApiKey(""); setAccessKeyId(""); setSecretAccessKey(""); };

  return <div className="ac-panel ac-provider">
    <div className="ac-row">
      <div className="flex items-center gap-2.5 flex-wrap"><span className="text-sm font-medium text-primary-text">{p.displayName}</span><span className="text-xs uppercase text-secondary-text border border-divider rounded px-1.5 py-0.5">{selectedCapability==="voice" ? DOUBAO_TTS[p.config.voiceOptions?.protocol]?.label || "历史语音" : p.kind}</span>{p.isDefault && <Badge>电商默认</Badge>}{p.config.studioDefault && selectedCapability==="voice" && <Badge>当前视频旁白</Badge>}{p.config.studioDefault && scope === "public" && <Badge>{selectedCapability === "video" ? "默认视频模型" : selectedCapability === "animation" ? "默认动画模型" : "默认生图模型"}</Badge>}{p.isPlanner && <Badge>后台自动调用</Badge>}<span className="text-xs text-secondary-text">{selectedCapability === "animation" ? "按实际 token 扣积分" : selectedCapability === "voice" ? `每段最多 ${p.creditCost} 积分` : scope === "language" ? `${p.creditCost} 积分/次` : `$${p.costPerImage}/次`}</span></div>
      <div className="flex items-center gap-3 flex-wrap"><label className="flex items-center gap-1.5 text-xs text-secondary-text">优先级<input type="number" min={1} defaultValue={p.priority} onBlur={e => { const value = Number(e.target.value); if (value && value !== p.priority) onPatch(p.id, { priority: value }, "优先级已更新"); }} className="w-14" /></label>{scope === "public" && <button onClick={() => onPatch(p.id, { studioDefault: true })} disabled={p.config.studioDefault} className="text-xs text-secondary-text disabled:opacity-40">设为默认</button>}{scope === "language" && <button onClick={() => onPatch(p.id, { isPlanner: true })} disabled={p.isPlanner} className="text-xs text-secondary-text disabled:opacity-40">设为后台通用模型</button>}<button onClick={() => onPatch(p.id, { isActive: !p.isActive }, p.isActive ? "已停用" : "已启用")} className={`relative w-10 h-5.5 rounded-full ${p.isActive ? "bg-primary" : "bg-divider-strong"}`} aria-label={`启用 ${p.displayName}`} aria-pressed={p.isActive}><span className={`absolute top-0.5 w-4.5 h-4.5 rounded-full bg-bg-page transition-transform ${p.isActive ? "translate-x-[18px]" : "translate-x-0.5"}`} /></button>
        <button className="ac-btn ac-fold" type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
          {expanded ? "收起" : "展开"}<ChevronDown size={14} />
        </button>
      </div>
    </div>
    <div className="ac-provider-body space-y-4" hidden={!expanded}>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      <Field label="显示名称（模型映射名）"><input value={displayName} maxLength={100} onChange={e => setDisplayName(e.target.value)} placeholder="用户看到的名称" /></Field>
      <Field label={selectedCapability === "upscale" ? "超分算法（固定）" : selectedCapability === "ocr" ? "OCR 视觉模型 ID / Endpoint ID" : "模型名 / 火山 Endpoint ID"}><input readOnly={p.kind === "volc-visual" || selectedCapability === "voice"} value={model} maxLength={128} onChange={e => setModel(e.target.value)} placeholder={selectedCapability === "video" ? "供应商提供的实际视频模型 ID" : selectedCapability === "ocr" ? "支持读图的模型名或 Endpoint ID" : "例如：gpt-image-2"} /></Field>
      {selectedCapability === "voice" ? <Field label="用途"><select value="voice" disabled><option value="voice">旁白配音 · 语音模型</option></select></Field> : selectedCapability === "animation" ? <Field label="用途"><select value="animation" disabled><option value="animation">HTML 视频 / SVG 动画 · Agent 模型</option></select></Field> : <Field label="用途"><select value={["image", "language"].includes(selectedCapability) ? selectedScope : selectedCapability} onChange={e => {
        const purpose = e.target.value;
        setSelectedScope(purpose === "video" ? "public" : ["public", "language"].includes(purpose) ? purpose : "tool");
        setSelectedCapability(["public", "tool"].includes(purpose) ? "image" : purpose);
        if (purpose === "video" && !videoOptions) setVideoOptions(videoModelOptions(p.kind));
        if (p.kind === "volc-visual") setModel(purpose === "upscale" ? "lens_vida_nnsr" : "entity_seg");
      }}>{VIDEO_KINDS.includes(p.kind) && <option value="video">视频生成 · 用户可选</option>}{p.kind === "minimax" && <option value="public">生图模型 · 用户可选</option>}{!["volc-visual", "fal", "minimax", "zzshu", "gptbest", "iagent"].includes(p.kind) && <><option value="public">生图模型 · 用户可选</option>{p.kind !== "gemini" && <option value="language">后台通用大语言模型</option>}<option value="tool">图像编辑 · 工具专用</option></>}{["openai", "volcengine"].includes(p.kind) && <option value="ocr">OCR 文字识别 · 独立模型</option>}{["volc-visual", "fal"].includes(p.kind) && <option value="segment">物体分割</option>}{p.kind === "fal" && <option value="split">图层拆分</option>}{p.kind === "volc-visual" && <option value="upscale">图片超分 · 火山 2×</option>}</select></Field>}
      {p.kind === "volc-visual" ? <><Field label={`Access Key ID (AK)${p.config.hasAccessKey ? " · 已配置" : ""}`}><input type="password" autoComplete="off" value={accessKeyId} onChange={e => setAccessKeyId(e.target.value)} placeholder={p.config.hasAccessKey ? "留空不变更" : "填写 AK"} /></Field><Field label={`Secret Access Key (SK)${p.config.hasSecretKey ? " · 已配置" : ""}`}><input type="password" autoComplete="off" value={secretAccessKey} onChange={e => setSecretAccessKey(e.target.value)} placeholder={p.config.hasSecretKey ? "留空不变更" : "填写 SK"} /></Field></> : <Field label={<>API Key {p.config.hasKey && <span className="text-success">（{p.config.keyMasked || "已配置"}）</span>}</>}><input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder={p.config.hasKey ? "留空不变更" : "sk-…"} /></Field>}
      <Field label="Base URL（对应协议地址）"><input type="url" readOnly={selectedCapability === "voice"} value={baseURL} onChange={e => setBaseURL(e.target.value)} placeholder="支持 HTTP / HTTPS，留空使用官方地址" /></Field>
      {selectedCapability !== "animation" && <Field label="每次模型请求积分"><input disabled={["ocr", "upscale"].includes(selectedCapability)} type="number" min="0" max="100000" step="1" value={creditCost} onChange={e => setCreditCost(e.target.value)} /></Field>}
      {scope !== "language" && !["animation","voice"].includes(selectedCapability) && <Field label="预估成本（美元/次）"><input type="number" min="0" step="0.001" value={costPerImage} onChange={e => setCost(e.target.value)} /></Field>}
    </div>
    {selectedCapability === "video" && <VideoSecondPricing value={p.config.videoPricing || {}} onChange={videoPricing => onPatch(p.id, { videoPricing })} />}
    {selectedCapability === "video" && videoOptions && <><Field label="视频接口协议"><select value={videoKind} onChange={event => { const kind = event.target.value; setVideoKind(kind); setVideoOptions(videoModelOptions(kind)); }}>{VIDEO_KINDS.map(kind => <option key={kind} value={kind}>{VIDEO_PROTOCOLS[kind].label}</option>)}</select></Field><VideoOptions kind={videoKind} value={videoOptions} onChange={setVideoOptions} /></>}
    {selectedCapability === "voice" && <><SpeechFields value={voiceOptions} onChange={setVoiceOptions} applyPreset={preset=>{setBaseURL(preset.baseURL);setModel(preset.model);}}/>
      <VoiceListEditor fieldRef={voiceListRef} key={voiceOptions.protocol} value={voiceOptions.voices} onChange={voices=>setVoiceOptions(updateVoices(voiceOptions,voices))}/>
      <SpeechChecks provider={p} busy={saving} probe={probe} onPatch={onPatch}/></>}
    {selectedCapability === "animation" && <AnimationSettingsFields value={animation} onChange={patch => setAnimation(value => ({ ...value, ...patch }))} />}
    {p.kind === "minimax" && <MiniMaxNotice />}
    {["ocr", "upscale"].includes(selectedCapability) && <p className="text-xs text-secondary-text">{selectedCapability === "ocr" ? "OCR 独立调用此视觉大模型；不会改变后台通用大模型。识别后返回文字与估算位置。" : "火山图片超分 · 原生 2× · 输入最大 5 MB，宽 50–2128、高 50–4064 像素。"} 用户扣费以“工具配置”的单次积分为准。</p>}
    <div className="flex items-center gap-3 flex-wrap"><button onClick={save} disabled={saving || !displayName.trim() || !model.trim()} className="h-9 px-4 rounded-[10px] bg-primary text-primary-btn-text text-xs font-medium inline-flex items-center gap-1.5">{saving && <LoaderCircle size={12} className="animate-spin" />}保存配置</button>{!["video","voice"].includes(selectedCapability) && <TestButton label="测试功能（产生上游费用）" busy={testingId === `${p.id}:${testMode}`} disabled={!p.isActive} result={imageTest} onClick={() => onTest(p.id, testMode)} />}</div>
    </div>
  </div>;
}

const VOICE_LINE = /^([a-zA-Z0-9_.:-]{1,64})\s+(.{1,40})$/, LINE_BREAK = String.fromCharCode(10);
function parseVoiceLines(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const voices = lines.map(line => VOICE_LINE.exec(line)).map(match => match && { id: match[1], label: match[2].trim() });
  return voices.every(Boolean) && voices.length >= 1 && voices.length <= 128 && new Set(voices.map(voice => voice.id)).size === voices.length ? voices : null;
}

function updateVoices(options,voices) {
  const visible=id=>voices.some(voice=>!voice.hidden && voice.id===id);
  return {...options,voices,defaultVoice:visible(options.defaultVoice)?options.defaultVoice:"",
    englishVoice:visible(options.englishVoice)?options.englishVoice:""};
}
function VoiceListEditor({ value, onChange, fieldRef }) {
  const [draft, setDraft] = useState(() => value.map(voice => `${voice.id} ${voice.label}`).join(LINE_BREAK));
  const invalid = !parseVoiceLines(draft);
  return <><Field label="可选音色（每行：音色 ID 空格 显示名称，最多 128 个）"><textarea ref={fieldRef} rows={4} required value={draft} aria-invalid={invalid} onChange={event => {
    setDraft(event.target.value);
    const parsed = parseVoiceLines(event.target.value);
    event.target.setCustomValidity(parsed ? "" : "请修正音色列表后再保存。");
    if (parsed) onChange(parsed.map(v=>({...value.find(old=>old.id===v.id),...v})));
  }} placeholder="音色 ID 显示名称" /></Field>{invalid && <p role="alert" className="text-xs text-danger">请按“音色 ID 显示名称”逐行填写，ID 只能包含字母、数字和 _ . : -，且不能重复。</p>}
    <details className="text-xs space-y-2" open><summary>勾选需要上架的音色 · 未勾选的不向用户展示</summary>
      {value.map((v,i)=><div key={v.id} className="flex flex-wrap gap-3 items-center">
        <label><input type="checkbox" disabled={invalid} checked={!v.hidden} onChange={e=>onChange(value.map((x,j)=>j===i?{...x,hidden:!e.target.checked}:x))}/> {v.label}</label>
        <input aria-label={`${v.label} 声音特征`} placeholder="沉稳、明亮、叙事…" value={v.traits||""} maxLength={80} disabled={invalid} onChange={e=>onChange(value.map((x,j)=>j===i?{...x,traits:e.target.value}:x))}/>
      </div>)}
    </details></>;
}

function VoiceChannelFields({ channel, setChannel }) {
  return <div className="space-y-3"><div className="grid grid-cols-1 md:grid-cols-3 gap-3">
    <Field label="语音服务"><input readOnly value="火山引擎 · 豆包语音" /></Field>
    <Field label="显示名称"><input required value={channel.displayName} maxLength={100} onChange={event => setChannel(value => ({ ...value, displayName: event.target.value }))} placeholder="例如：标准旁白配音" /></Field>
    <Field label="语音模型名"><input readOnly required value={channel.model} maxLength={128} onChange={event => setChannel(value => ({ ...value, model: event.target.value }))} placeholder="供应商提供的 TTS 模型 ID" /></Field>
    <Field label="API Key"><input required type="password" value={channel.apiKey} maxLength={4096} onChange={event => setChannel(value => ({ ...value, apiKey: event.target.value }))} placeholder="sk-…" /></Field>
    <Field label="Base URL（API 前缀）"><input readOnly required type="url" value={channel.baseURL} maxLength={500} onChange={event => setChannel(value => ({ ...value, baseURL: event.target.value }))} placeholder="例如 https://api.example.com/v1" /></Field>
    <Field label="每段旁白积分"><input type="number" min="0" max="100000" step="1" value={channel.creditCost} onChange={event => setChannel(value => ({ ...value, creditCost: event.target.value }))} /></Field>
  </div><SpeechFields value={channel.voiceOptions || {voices:[]}} onChange={voiceOptions=>setChannel(value=>({...value,voiceOptions}))} applyPreset={({baseURL,model,label})=>setChannel(value=>({...value,baseURL,model,displayName:label,apiKey:""}))}/>
    <VoiceListEditor key={channel.voiceOptions?.protocol} value={channel.voiceOptions?.voices || []} onChange={voices => setChannel(value => ({ ...value, voiceOptions: updateVoices(value.voiceOptions,voices) }))} /></div>;
}

function MiniMaxNotice() { return <p className="text-xs text-secondary-text">MiniMax 当前接入 image-01 文生图；不支持参考图或图像编辑。宽高各为 512–2048 像素、8 的倍数，提示词最多 1500 字符；不支持 4K。</p>; }
function Badge({ children }) { return <span className="text-xs font-medium text-primary bg-primary-muted border border-primary/30 rounded-full px-2 py-0.5">{children}</span>; }
function TestButton({ label, busy, disabled, result, onClick }) { return <><button onClick={onClick} disabled={busy || disabled} className="h-9 px-4 rounded-[10px] border border-divider text-primary-text text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50">{busy ? <LoaderCircle size={12} className="animate-spin" /> : <Zap size={12} />}{label}</button>{result && <span className={`text-xs ${result.ok ? "text-success" : "text-danger"}`}>{result.ok ? `✓ ${result.durationMs}ms` : `✗ ${result.error || result.code || "failed"}`}</span>}</>; }
