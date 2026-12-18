// These instructions describe a storytelling method. A new director receives
// no fixed scene indices or drawing selectors from the old film.
const structures={
  explain:["question","mechanism","resolution",
    "按题目和文稿的范围展开，先理清各部分的关系，再用看得见的变化说明原因。",
    "Keep the scope of the brief and text. Relate the parts and show how a mechanism produces a visible change."],
  history:["question","context","evidence",
    "按题目和文稿划定历史范围，串联范围内的重要变化，区分先后与并存。",
    "Follow the time span of the brief and text. Connect historical changes and distinguish successive events from concurrent ones."],
  data:["question","evidence","resolution",
    "沿用同一组数据、单位与来源，先交代比较基准，再用图形展示差异。只说明数据支持的结论。",
    "Keep one dataset, unit and source. Establish the baseline and illustrate only differences the data supports."],
  story:["context","turn","resolution",
    "跟住同一位主角或一件道具，让意外改变下一步行动，结尾用开场的细节回应。",
    "Follow a character or prop through a turn that changes the next action. Pay off an opening detail."],
  travel:["context","example","resolution",
    "沿一条路线或同一观察点展开，抓住途中一个具体细节，结尾呼应出发时的景象。",
    "Follow a route or viewpoint through a telling detail and echo the opening view at the end."],
  tutorial:["example","mechanism","evidence",
    "用同一个案例做教程，演示操作，突出关键选择，把操作前后的效果放在一起核对。",
    "Build a tutorial around one task, highlight the decisive choice and compare the result with the starting state."],
  product:["context","example","resolution",
    "用一个可感知的细节引出产品，展示使用过程，最后落到具体体验。保留文稿给出的性能边界。",
    "Introduce the product through a sensory detail, demonstrate it and end on a concrete experience within the supplied claims."],
  brand:["context","turn","resolution",
    "让同一个视觉元素经过有意义的变化，最后回到品牌或活动的核心信息。",
    "Transform a recurring visual element and resolve it into the central message of the brand or event."],
};
export function templateStructure(item,zh) {
  const type=({science:"explain",tech:"explain",ai:"tutorial",camera:"tutorial",marker:"tutorial",travel:"travel",
    comic:"story",stick:"story"})[item.topic] ||
    ({market:"story",launch:"explain",compare:"data",fraction:"explain",lunar:"explain",route:"explain"})[item.id] ||
    item.genre;
  const row=structures[type] || structures.explain;
  return {roles:row.slice(0,3),direction:row[zh?3:4]};
}
