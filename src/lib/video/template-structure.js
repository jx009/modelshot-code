// These instructions describe a storytelling method. A new director receives
// no fixed scene indices or drawing selectors from the old film.
const structures={
  explain:["question","mechanism","resolution",
    "让观众先猜结果，跟踪同一个对象的变化，再用看得见的结果解释原因。",
    "Explain the change by following one object from a prediction to an observable result."],
  history:["question","context","evidence",
    "讲历史时围绕一个具体时间点，区分同时发生和先后发生的事件，在时间线上指出依据。",
    "Anchor the historical account in a specific date and use the timeline to distinguish overlap from succession."],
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
