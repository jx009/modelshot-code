// A typical request: rules for the whole film, a rough picture plan by time
// and, separately, the words to read. The seconds do not match the speech.
export const rules="竖版50秒《面团为什么会变大？》，中文科普。左上角留空，不加推广角标。严格照原稿配音，不要朗读分镜说明。第一秒就出现气泡，不加片头空转。\n主体居中，底部留安全区。";
export const times=[[0,4],[4,12],[12,23],[23,35],[35,44],[44,50]];
export const pictures=["俯拍面团，第一个气泡定格。","高亮“酵母”，推进面团剖面。","依次点亮“称量 → 揉面 → 发酵”，演示倒入温水。",
  "展示问题“气从哪来？”及9:16、50秒，小气泡在面筋里出现。","播放气泡变大的过程，橙色线标出面筋，字幕点题“酵母会呼气”。","定格整只面包，署名片名。"];
export const board=pictures.map((text,i)=>times[i].join("–")+"秒"+text);
export const copy=["一团面，放着放着怎么就变大了？","先看这一秒。面团里的气，究竟是揉进去的，还是自己长出来的？","称好面粉，倒温水，揉匀，然后盖上布等它发酵。",
  "我只问一件事，气从哪来？酵母吃掉面里的糖，会呼出二氧化碳。","气被面筋兜住，气泡就一点点撑大。要是面筋断了，气就跑光了。","下次揉面，记得给它一点时间。"];
export const brief=[rules,...board].join("\n");
