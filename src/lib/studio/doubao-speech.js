// Public product identifiers only. Never derive an upstream URL from a submitted voice ID.
export const DOUBAO_TTS = {
  volc3: { label:"豆包语音合成 3.0", model:"doubao-seed-tts-3.0", baseURL:"https://voice.cn-beijing.volces.com", language:"zh-CN" },
  volc: { label:"豆包语音合成 2.0", model:"seed-tts-2.0", baseURL:"https://openspeech.bytedance.com", language:"zh-CN" },
};

// The same display name has distinct speaker IDs across generations. Only two
// start visible so that a new channel can be fully audited before publication.
const speakers = {
  volc3: [
    ["multi_female_zhixingnv_v3_uranus_bigtts", "知性女声", "女声、讲解"],
    ["multi_male_m191_v3_uranus_bigtts", "云舟", "男声、叙事"],
    ["multi_female_liuchangnv_v3_uranus_bigtts", "流畅女声", "女声、视频配音"],
    ["multi_male_ruyayichen_v3_uranus_bigtts", "儒雅逸辰", "男声、视频配音"],
    ["multi_female_tuanzi_v3_uranus_bigtts", "团子", "女声、科普"],
    ["multi_female_wenrouxiaoya_v3_uranus_bigtts", "温柔小雅", "女声、故事"],
    ["multi_male_yangguangqingnian_v3_uranus_bigtts", "阳光青年", "男声、产品"],
    ["multi_male_jamie_v3_uranus_bigtts", "Jamie", "男声、英语"],
  ],
  volc: [
    ["zh_female_vv_uranus_bigtts", "Vivi", "女声、讲解"],
    ["zh_male_m191_uranus_bigtts", "云舟", "男声、叙事"],
    ["zh_female_liuchangnv_uranus_bigtts", "流畅女声", "女声、视频配音"],
    ["zh_female_xiaohe_uranus_bigtts", "小何", "女声、知识"],
    ["zh_male_dayi_uranus_bigtts", "大壹", "男声、视频配音"],
    ["zh_female_cancan_uranus_bigtts", "知性灿灿", "女声、故事"],
  ],
};

export function doubaoPreset(protocol) {
  const voices=speakers[protocol].map(([id,label,traits],i)=>({id,label,traits,hidden:i>=2}));
  return {protocol,language:"zh-CN",speed:true,voices,defaultVoice:voices[0].id};
}

export function isDoubaoChannel(config) {
  const {voiceOptions:options,model,baseURL}=config || {};
  const protocol=options?.protocol;
  if (typeof protocol!=="string" || !Object.hasOwn(DOUBAO_TTS,protocol)) return false;
  const spec=DOUBAO_TTS[protocol];
  return model===spec.model && typeof baseURL==="string" && baseURL.replace(/\/+$/, "")===spec.baseURL &&
    (protocol!=="volc3" || !options.appId) && Array.isArray(options.voices) && options.voices.length>0 &&
    options.voices.every(v=>typeof v?.id==="string" && /^[a-zA-Z0-9_-]{1,64}$/.test(v.id) && (protocol==="volc3")===v.id.includes("_v3_"));
}

// An enabled channel may be staged for QA. Only the single admin-designated
// channel can be used to generate a new user take, including retries and auditions.
export function selectedSpeech(cfg) {
  return cfg?.studioCapability==="voice" && cfg.studioDefault===true && isDoubaoChannel(cfg);
}
