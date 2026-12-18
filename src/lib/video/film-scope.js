// Scope is inferred from the author's words only. Research, templates, model
// proposals and tool replies cannot promote an example to the subject.
const overview=/概览|总览|综述|通史|一览|全貌|全史|各个阶段|主要类型|全历程|历代|各朝|历朝|overview|survey of|across (?:the )?(?:ages|centuries)|all (?:the )?(?:major )?(?:stages|periods|types)/i;
const chronology=/更替|变迁|演变|演进|发展史|发展历程|历史沿革|兴衰|朝代顺序|chronolog|succession|evolution|timeline|rise and fall|history of/i;
const compare=/比较|对比|异同|区别|compare|comparison|versus|\bvs\.?\s/i;
const narrow=/只(?:说|看|讲|谈|要讲|介绍|分析|讨论|聚焦|关注|围绕)|仅(?:限|讲|看|介绍|讨论)|聚焦|专讲|专题|缩小到|为例|为切入点|以[^,。]{1,22}为主(?!线)|focus (?:on|only)|only (?:cover|discuss|show)|case study|as (?:an? )?example|zoom in on/i;
const supplied=/逐字|照读|原文不动|按原稿|保留原文|verbatim|word.for.word/i;
const range=/(?:从|自)[^,。]{1,20}(?:到|至)|\p{Script=Han}(?:至|到)\p{Script=Han}.{0,6}(?:时期|朝代|朝|末年)|\bfrom .{1,40} (?:to|through)\b|\bbetween .{1,30} and\b/iu;

function classify(input) {
  const text=input.normalize("NFKC").trim()
    .replace(/(?:不要|不能|别|不)(?:再)?(?:只讲|仅讲|聚焦|局限于|只看|只说|以.{1,18}为例)|(?:do not|don't) (?:only |just )?(?:focus on|cover)/gi,"");
  if (supplied.test(text)) return {kind:"source"};
  if (narrow.test(text) || /(?:不要|不做|别讲).{0,4}(?:通史|概览|全史)|no overview/i.test(text)) return {kind:"focus"};
  if (compare.test(text)) return {kind:"compare"};
  const survey=overview.test(text);
  const dynasties=/(?:朝代|王朝).{0,6}(?:更替|变迁|演变|顺序|兴衰)|(?:历代|历朝|各朝).{0,4}(?:王朝|朝代)|dynasties|dynastic succession/i.test(text);
  const bounded=range.test(text);
  const timeline=chronology.test(text) || dynasties || bounded || /通史|历代|各朝|历朝/.test(text);
  if (!survey && !timeline) {
    if (/改(?:为|成)(?:讲|介绍|做)|换题|换个主题|换成讲|instead of|change (?:the )?(?:topic|subject)/i.test(text)) return {kind:"auto"};
    return null;
  }
  // An explicit interval or a question about causes can be answered at its
  // own scale. Do not infer an entire national history from the word "history".
  if (!survey && /为什么|为何|原因|成因|规律|机制|如何看待|why\b|causes? of|mechanism/i.test(text)) return {kind:"focus"};
  const national=/(?:中国|中國|中华)(?:的|古代|历史|历代|各个|主要|历朝|各朝|封建|古今|\s)*(?:王朝|朝代)|Chinese (?:imperial )?dynast|dynasties of (?:imperial )?China|dynastic succession in China/i;
  const dynasticSurvey=(dynasties || survey) && national.test(text) && !bounded &&
    !/时期|期间|世纪|公元|\d{3,4}年|以来|以前|以后|之前|之后|(?:初|末|晚)[期年]|之间|阶段中|更替中|between|since|before|after|centur|during|under the/i.test(text);
  return {kind:timeline || dynasticSurvey?"timeline":"overview",survey:survey || dynasticSurvey,dynasticSurvey};
}

export function editorialScope(messages,hasMaterial=false) {
  let scope={kind:"auto"};
  for (const message of messages || []) {
    if (message.role!=="user" || message.scene || message.frameTime!=null || !message.text) continue;
    const next=classify(message.text);
    if (next) scope=next;
  }
  // An uploaded text may supply narrower boundaries or exact wording.
  return hasMaterial ? {kind:scope.kind,sourced:true} : scope;
}

export function scopeDirection(scope) {
  const rules=[
    "Keep the user's subject, question, time span, requested parts and level of detail. Apply explicit revisions first. Before choosing a hook, identify what a viewer must learn to answer that exact brief. Check the title, opening, body and conclusion against it. Never substitute a more dramatic subtopic.",
    "For a survey, cover its major parts in the body. For a journey through time, connect changes across the requested span. For a focused question, stay within its boundaries. Examples and visual motifs serve that scope. Compress detail before dropping breadth."
  ];
  if (scope.kind==="focus") rules.push("Respect the requested case, lens or limit. Explain it in depth without expanding to a general survey.");
  if (scope.kind==="compare") rules.push("Give each requested subject substantive treatment under the same comparison criteria.");
  if (scope.kind==="overview") rules.push("Build a map of the whole subject. Group related parts, explain what distinguishes them, and show how they fit together.");
  if (scope.kind==="timeline") rules.push("Trace the period from its beginning through meaningful intermediate changes to its endpoint. Show what changed between stages and what carried over. Keep the chronology visible even if the opening jumps ahead.");
  if (scope.dynasticSurvey) rules.push("The request covers Chinese dynastic succession across eras. Span early dynasties, the cycles of division and reunification in the middle, and the final imperial dynasties. Explain representative transitions and overlapping regimes. A single succession, region or household cannot carry the entire film.");
  if (scope.sourced || scope.kind==="source") rules.push("Honor the supplied text and its boundaries. Do not fill gaps with invented material.");
  if (scope.survey) rules.push("In write_story (or the final confirm_script without an outline), supply coverage as an array of at least two distinct short names of major periods or branches, in presentation order. Copy each name verbatim from a spoken line (proof or visualSummary for silent passages). Explain them across the body. Several can share a shot. Retain these key terms from the outline in the final script.");
  return rules.join(" ");
}

// Older outlines have no coverage contract. A new survey can be written
// directly without forcing the old case into the script or buying a new
// outline. Preserve any already accepted batches and their numbering.
export function scriptOutline(draft,scope) {
  if (!draft?.draft || (scope?.survey && !draft.partial && !draft.story?.coverage)) return;
  return draft.story;
}

// A period named in the title, an intent or the final takeaway alone does
// not establish coverage. Inspect the content the viewer will actually get.
const normalize=value=>value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
const eraFamilies=[
  /夏商|商周|商朝|周朝|西周|东周|先秦|春秋|战国|秦|汉朝|汉代|西汉|东汉|两汉|汉初|汉末|\b(?:shang|zhou|qin|han|warring states)\b/i,
  /三国|两晋|魏晋|南北朝|北魏|隋|唐朝|唐代|唐末|盛唐|大唐|唐宋|五代|十国|两宋|北宋|南宋|宋朝|宋代|宋辽|宋金|辽宋|西夏|\b(?:three kingdoms|jin|sui|tang|song|liao|five dynasties)\b/i,
  /元朝|元代|元、?明|蒙元|元灭|明朝|明代|明、?清|明末|清朝|清代|大清|晚清|清末|清帝|清军|清廷|辛亥|\b(?:yuan|ming|qing)\b/i
];

export function checkCoverage(scope,labels,rows) {
  if (!scope?.survey) return;
  // Ignore a roll call spanning all eras in a single opening or closing.
  // A continuous shot can still teach several stages in separate clauses.
  const units=rows.length===1?rows[0].split(/[。！？；，.!?;,]/u).filter(Boolean):rows;
  if (scope.dynasticSurvey) {
    const mentions=units.map(text=>eraFamilies.filter(pattern=>pattern.test(text)));
    const evidence=mentions.filter(group=>group.length && (units.length<=2 || group.length<eraFamilies.length));
    const eras=new Set(evidence.flat());
    const knownLanguage=mentions.some(group=>group.length) || units.some(text=>/\p{Script=Han}/u.test(text));
    if (knownLanguage && (eras.size<2 || (units.length>2 && evidence.length<2))) {
      throw new Error("Scope mismatch: this is a survey of Chinese dynastic succession. Explain transitions across early, middle and late eras in the body. Do not concentrate on a single episode or append a list of names.");
    }
    // Accept a complete, independently recognizable arc from an older tool
    // client. A missing metadata field alone should not cost another turn.
    if (labels==null && eras.size===eraFamilies.length) {
      labels=eraFamilies.map(pattern=>units.find(text=>pattern.test(text)).match(pattern)[0]);
    }
  }
  const names=Array.isArray(labels)?labels.filter(s=>typeof s==="string").map(s=>s.trim()).filter(Boolean):[];
  const keys=[...new Set(names.map(normalize).filter(Boolean))];
  if (keys.length<2 || names.length!==keys.length || names.some(name=>name.length>80)) {
    throw new Error("Scope mismatch: provide coverage as distinct short names of the major periods or branches in the user's overview. Use each name verbatim in the body.");
  }
  const body=units.map(normalize);
  const missing=keys.find(key=>!body.some(unit=>unit.includes(key)));
  if (missing) throw new Error("Scope mismatch: explain the missing coverage item in the actual narration or silent action: "+missing);
  const sections=body.filter(unit=>keys.some(key=>unit.includes(key)));
  if (units.length>1 && sections.length<2) throw new Error("Spread coverage through the body. Explain the major parts separately rather than listing them together.");
  return names;
}
