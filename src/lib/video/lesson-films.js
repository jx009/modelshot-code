import {readingTime} from "./film-pacing.js";
import {millis,MAX_FILM_SECONDS} from "./shot-plan.js";

const history=[
  ["为什么有时会出现几个王朝？","Why do dynasties overlap?",
    "如果把中国历史画成一条线，就会遇到一个难题。同一年，为什么可能有几个王朝？",
    "Try drawing Chinese history as a line. What happens when several dynasties share a single year?"],
  ["从诸侯到郡县","From states to commanderies",
    "周王室的力量逐渐减弱，诸侯彼此争雄。到公元前二百二十一年，秦统一六国，把郡县制度推向全国。",
    "As the Zhou court weakened, competing states gained power. In 221 BCE, Qin unified the six rival states and extended its system of commanderies and counties."],
  ["统一之后，线又分开","One line branches again",
    "秦朝很快灭亡，汉朝延续了许多秦的制度。可到了东汉末年，地方势力壮大，魏、蜀、吴三国先后出现。",
    "Qin soon fell. Han kept many of its institutions, but regional power grew late in Eastern Han. Three kingdoms emerged, Wei, Shu and Wu."],
  ["分合之间","Dividing and reuniting",
    "西晋短暂统一后，南北再度分立。直到五百八十九年，隋灭陈，分开的线才又合到一起。",
    "Western Jin briefly reunited the realm. North and south split again. In 589, Sui conquered Chen and the divided lines came together."],
  ["同一年的三条线","Three lines in the same year",
    "唐朝结束后，又有五代十国。到一〇五〇年，北宋、辽和西夏同时存在，不能把它们排成前后相接的三段。",
    "After Tang came the Five Dynasties and Ten Kingdoms. In 1050, Northern Song, Liao and Western Xia existed at the same time. Their timelines must run side by side."],
  ["元、明与清","Yuan, Ming and Qing",
    "一二七九年，元灭南宋。一三六八年，明朝建立。一六四四年，清军入关，清朝的统治延续到一九一二年。",
    "In 1279, Yuan conquered Southern Song. Ming was founded in 1368. Qing forces entered through Shanhai Pass in 1644. Qing rule lasted until 1912."],
  ["先看时间，再看并存","Read across the lines",
    "所以，读一张朝代表，既要顺着时间看谁接替了谁，也要横着看，同一年有哪些政权并存。",
    "So read a timeline in both directions. Follow the years to see succession, then look across a single year to see who coexisted."],
];
const handshake=[
  ["两边都能听见吗？","Can both ends hear?",
    "打开一个使用 TCP 的网页时，浏览器和服务器先要确认，两边发出的消息都能被对方收到。",
    "When a web page uses TCP, the browser and server first check that messages can travel in both directions."],
  ["第一次，发出起点","A starting number",
    "浏览器先发一个同步请求。假设它选的起始序号是一百，服务器收到后就知道了这个起点。",
    "The browser sends a synchronization request. Suppose its starting sequence number is one hundred. The server now knows that starting point."],
  ["第二次，带回两个信息","One reply, two facts",
    "服务器回复说，下一个序号我等一百零一。为什么加一？因为同步标记占用一个序号。同时，服务器也发出自己的起始序号，五百。",
    "The server replies that it expects one hundred and one next. Why add one? The synchronization flag consumes a sequence number. The reply also carries the server’s starting number, five hundred."],
  ["还缺谁的确认？","Who is still waiting?",
    "到这里，浏览器已经收到了回复。可是站在服务器这边看，它还不知道，自己的五百有没有送到。",
    "The browser has received the reply. From the server’s side, one question remains. Did its own starting number arrive?"],
  ["第三次，确认送达","The third message",
    "于是浏览器再发一次确认，告诉服务器，接下来我等五百零一。这时服务器也收到了自己需要的答案。",
    "So the browser acknowledges the reply. It expects five hundred and one next. Now the server has the answer it needed."],
  ["一次往返，外加一次确认","A round trip and a reply",
    "把三条消息连起来看，第二条既是确认，也是请求。两边都确认了对方的起点，这就是三次握手。",
    "Read all three messages together. The second one is both an acknowledgment and a request. Each side has confirmed the other’s starting number. That is the three-way handshake."],
];
function lesson(id,genre,style,rows,titles,motifs,motion,palette) {
  // One catalog clock for both translations. Each language has its own cuts.
  const estimates=[2,3].map(col=>rows.reduce((sum,row)=>sum+readingTime(row[col])+.2,0));
  const duration=Math.min(MAX_FILM_SECONDS,millis(Math.max(...estimates)+.4));
  return {id,genre,style,duration,kind:"html",ratio:"16:9",version:1,lesson:true,
    title:titles[0],titleEn:titles[1],motif:motifs[0],motifEn:motifs[1],palette,motion,
    beats:rows.map(r=>r[0]),beatsEn:rows.map(r=>r[1]),narration:rows.map(r=>r[2]),narrationEn:rows.map(r=>r[3]),
    tone:genre==="history"?"documentary":"teacher"};
}
export const lessonFilms=[
  lesson("dynasty-river","history","archive",history,
    ["朝代更替，为什么有时会并行？","When dynasties overlap"],
    ["在山水长卷上看时间线分开、交汇，读懂王朝的先后与并存。","Follow branching rivers through the history of dynastic succession."],
    "Use a continuous engraved landscape, a slow parallax pan and a fine gilt line that branches and rejoins as the argument develops. Hold the horizon across cuts.",
    ["#101b22","#fff1cf","#efbb72"]),
  lesson("tcp-handshake","explain","orbit",handshake,
    ["TCP 为什么要握手三次？","Why does TCP take three steps?"],
    ["固定两端设备，跟随每条消息往返，保留已经确认的序号。","Keep both endpoints in view and follow each message as it travels."],
    "Keep two detailed silhouettes in fixed positions. Draw fine directional paths between them in sync with the voice. Leave previous states visible at lower contrast.",
    ["#091c31","#eef8ff","#70e6cf"]),
];
