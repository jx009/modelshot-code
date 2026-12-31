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

// The same guidance for every brief. Which of these a request is, a survey,
// a journey through time or one focused question, is read from the author's
// words by the model. Matching keywords to pick a rule misread too many briefs.
export function scopeDirection(scope) {
  const rules=[
    "Keep the user's subject, question, time span, requested parts and level of detail. Apply explicit revisions first. Before choosing a hook, identify what a viewer must learn to answer that exact brief. Check the title, opening, body and conclusion against it. Never substitute a more dramatic subtopic.",
    "For a survey, cover its major parts in the body. For a journey through time, connect changes across the requested span. For a focused question, stay within its boundaries. Examples and visual motifs serve that scope. Compress detail before dropping breadth."
  ];
  if (scope?.sourced || scope?.kind==="source") rules.push("Honor the supplied text and its boundaries. Do not fill gaps with invented material.");
  return rules.join(" ");
}

// Older outlines have no coverage contract. A new survey can be written
// directly without forcing the old case into the script or buying a new
// outline. Preserve any already accepted batches and their numbering.
export function scriptOutline(draft,scope) {
  if (!draft?.draft || (scope?.survey && !draft.partial && !draft.story?.coverage)) return;
  return draft.story;
}

// Coverage names are kept as the author of the script wrote them. Whether a
// script covers its subject well is an editorial judgement. Comparing words,
// or a fixed list of periods for one particular topic, cannot make it and
// sent sound scripts back, so nothing is rejected here.
export function checkCoverage(scope,labels) {
  if (!scope?.survey || !Array.isArray(labels)) return;
  const names=[...new Set(labels.filter(s=>typeof s==="string").map(s=>s.trim()).filter(s=>s && s.length<=80))];
  return names.length?names:undefined;
}
