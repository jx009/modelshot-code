export const metricIds=['rings','gauge','ranked'];
export const metricDefaults={rings:[86,68,54],gauge:[24,56,83],ranked:[65,92,74]};

export function rankMetrics(values) {
  return values.map((v,j)=>({v,j})).sort((a,b)=>b.v-a.v);
}

// Use the same readings for the artwork, narration and director's notes.
// No assumptions about monotonic progress, which bar wins, or unique ranks.
export function metricNarration(v,zh) {
  const [a,b,c]=v.values.map(n=>n+"%");
  if (v.type==="rings") return zh?
    ["三个圆环，哪一项更接近目标？",`把圆环展开，依次是 ${a}、${b} 和 ${c}。`,"再看每一圈，缺口越小，离目标越近。"]:
    ["Which ring is closest to its goal?",`Unroll the rings. They read ${a}, ${b} and ${c}.`,"A smaller gap means less left to do."];
  if (v.type==="gauge") return zh?
    [`第一次记录，进度是 ${a}。`,`到第二个节点，仪表读数为 ${b}。`,`最后是 ${c}，和起点的 ${a} 比一比。`]:
    [`We start at ${a}.`,`The second reading is ${b}.`,`Compare the final ${c} with the starting ${a}.`];
  if (v.type!=="ranked") throw new Error("Unknown chart");
  const ranked=rankMetrics(v.values);
  const high=ranked[0].v;
  const best=ranked.filter(row=>row.v===high).map(row=>"ABC"[row.j]);
  const names=zh?best.join("、"):best.length===3?"A, B and C":best.join(" and ");
  return zh?["看 A、B、C 三项，谁的得分最高？","按同一把尺子，把得分从高到低排列。",
    `${names} ${best.length>1?"并列":""}最高，得分 ${high}%。`]:
    ["Which of A, B and C scores highest?","Rank the scores from high to low.",
    `${names} ${best.length>1?"tie":"leads"} at ${high}%.`];
}
