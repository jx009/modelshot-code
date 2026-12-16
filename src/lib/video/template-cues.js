// Each entry names the question, then pairs a literal spoken cue with the
// visible change in each drawing. Columns alternate Chinese and English.
// The question may include a standalone answer if the last line needs context.
// Keep story data outside the listing and out of style-only transfers.
export const templateCues = {
  song:[
    ["同一年，历史书上的几个政权能否同时存在？","Can several states share one year on a timeline?",
      "一〇五〇年这条竖线，同时穿过辽、北宋和西夏的时间带。","The 1050 marker crosses Liao, Northern Song and Western Xia at once."],
    ["一〇五〇年","ten fifty","铜钱方孔推近，露出年份。","Zoom through the square hole in the coin to reveal the year."],
    ["北宋、辽和西夏","Song, Liao and Western Xia","三张不同颜色的名牌并排出现。","Three colour-coded nameplates appear side by side."],
    ["三条时间带","three timelines","沿用名牌配色，竖线对齐三条时间带上的交点。","Keep the colours and align all three intersections on one cursor."]],
  waves:[
    ["耳机怎样减弱环境噪声？","How do headphones damp outside noise?",
      "耳机拾取噪声，发出反相声波，让波峰与波谷相遇，减小振幅。","The headphones measure noise and send an opposing wave to reduce its amplitude."],
    ["耳机","headphones","耳罩向两边打开，露出麦克风标记。","The cups separate to reveal the microphone label."],
    ["反相声波","opposite wave","让两条波形靠近同一基线，波峰对准波谷。","Move both waves onto one baseline, matching peaks to troughs."],
    ["减弱","reducing","回到耳机特写，保留一条振幅很小的波形。","Return to the headset with a small residual wave."]],
  citrus:[
    ["一片鲜橙怎么变成一口夏天？","How can one orange slice taste like summer?",
      "橙子切开，果瓣弹出，最后一片落到冒泡的杯沿。","The sliced orange bursts into wedges. One rests on a sparkling glass."],
    ["切成一片","Slice","旋转橙子横切面，露出放射状果瓣。","Rotate the orange cross section to show the wedges."],
    ["气泡","bubbles","果瓣向外散开，气泡从中间升起。","Send wedges outwards as bubbles rise between them."],
    ["鲜橙","orange","把橙色收进透明杯中，停在杯口。","Hold on the orange drink inside a clear glass."]],
  rain:[
    ["放学后遇上坏天气，谁会来接应？","Who will help on the way home from school?",
      "屋檐下等来的，是一位带着伞的朋友。","A friend arrives with an umbrella to share."],
    ["铃响","bell","斜格里先露出主角，天气线索落在身后。","Introduce the lead in a slanted panel against falling precipitation."],
    ["屋檐","eaves","把主角留在屋檐下，让视线转向画外。","Keep the lead under the awning and shift their gaze off screen."],
    ["一把伞","umbrella","雨伞从侧面滑入，把两个角色框在一起。","Slide in the umbrella to frame both characters."]],
  pulse:[
    ["这组用电量的峰值和最低值相差多少？","How far apart are the highest and lowest readings?"],
    ["十二组","twelve","十二根柱子共用零基线，保留组号和单位。","Keep the group numbers and units under twelve bars on one baseline."],
    ["第十组","Group ten","折线上的亮点标出最高值。","Mark the highest point on the line."],
    ["237","237","用括号把最高、最低两条线连起来，显示极差。","Bracket the high and low lines and show their spread."]],
  reef:[
    ["海底的花园是由什么组成的？","What makes up this underwater garden?"],
    ["不是花","no flowers","鱼群游过，露出成片的花状轮廓。","Fish move past a field of flower-like shapes."],
    ["触手","reaches out","放大一个珊瑚虫，食物落向伸出的触手。","Magnify a single polyp as a speck falls towards its tentacles."],
    ["群体","colony","拉远到蜂窝状排列，让每个小单元都可辨认。","Pull back to a honeycomb of individual units."]],
  exposure:[
    ["快门时间相同，为什么画面有明有暗？","Why can brightness vary at the same shutter speed?"],
    ["调光的门","doorway","沿旋转的镜头叶片找到中央透光孔。","Follow the moving blades to the lit opening at the centre."],
    ["开口","opening","固定左侧小孔，放大右侧开口。","Keep the left opening small and widen the right one."],
    ["进光越多","more light","并列同一人物的暗版和亮版，对照右侧变化。","Compare the same portrait in dim and bright light."]],
  loom:[
    ["一根线怎么织出花形？","How does one thread become a flower?",
      "同一根线反复交织，围绕花心旋转，织成花瓣。","Repeat the crossing thread around one centre to form petals."],
    ["丝线","thread","在圆框里描出第一条弯曲的线。","Trace one curved thread through the circle."],
    ["相遇","crossing","多条曲线依次穿过竖向细线。","Successive curves cross the vertical strands."],
    ["一朵花","flower","让交织的椭圆围绕同一花心旋转。","Rotate the interlaced loops around one centre."]],
  route:[
    ["丝路为何会有不同的走法？","Why were there several ways along the Silk Road?",
      "绿洲串起不同的商路，它们在多个节点连成网络。","Oases linked different trade routes into a network."],
    ["长安","Chang’an","从标有长安的起点描到第一个节点。","Trace a path from Chang’an to the first stop."],
    ["绿洲","Oases","切到沙地里的水面，岸边的棕榈叶逐一展开。","Cut to water in the sand as palm leaves open beside it."],
    ["网络","network","回到原图，在同一批节点间补出不同颜色的支路。","Return to the map and connect the stops with branching paths."]],
  coffee:[
    ["一杯可可怎样让节奏慢下来？","What makes a cup of cocoa feel like a pause?",
      "从可可豆到升起的热气，最后让镜头停在杯身的心形图案上。","Move from cocoa beans to rising steam and pause on the heart on the cup."],
    ["可可","cocoa","逐颗显出可可豆和表面纹路。","Reveal the beans and their ridges one at a time."],
    ["热气","Steam","俯视杯中旋涡，让白色热气向上飘。","Look down at the swirl as steam rises."],
    ["自己","yourself","切回侧面，杯身浮出一颗心。","Cut to the side of the cup as a heart appears."]],
  lunar:[
    ["月亮明明是圆的，为什么会有月牙？","Why can a round Moon look like a crescent?",
      "月球绕地球转，我们看见的亮面比例随之改变，于是有了月相。","As the Moon orbits Earth we see different fractions of its lit side, producing the phases."],
    ["太阳的光","sunlight","保持月面外轮廓不变，用箭头标出光的方向。","Show incoming light against the fixed lunar outline."],
    ["绕地球","orbits Earth","以地球为中心，让月球沿虚线移动。","Follow the Moon around Earth on the dotted orbit."],
    ["新月到满月","New Moon to full Moon","按弧线排出由暗到亮再变暗的月相。","Arrange the phases in an arc from dark to full and back."]],
  garden:[
    ["一颗光秃秃的星球能种出什么？","What will grow on a bare planet?"],
    ["种子","seed","种子落到小星球的弧面上。","Drop a seed onto the curved surface."],
    ["小雨","Rain","雨线落下时，从地面描出两片嫩叶。","Draw two sprouting leaves as rain falls."],
    ["都绿了","green","沿同一个球面接连长出一圈叶片。","Sprout a ring of leaves around the same globe."]],
  launch:[
    ["飞得够高就能入轨吗？","Is altitude enough to reach orbit?",
      "高度之外，还要有合适的水平速度，才能绕地球飞行。","In addition to altitude, orbit takes the right sideways speed."],
    ["飞得高","altitude","从发射架和烟团间竖直升起。","Rise vertically from the pad through a cloud of exhaust."],
    ["转向","turns","把竖直轨迹弯向一侧，火箭随之倾斜。","Bend the flight path sideways and tilt the rocket."],
    ["绕地球","circles Earth","沿地球弧面展示环绕运动。","Show the path curving around Earth."]],
  whale:[
    ["深海里的信怎样抵达远方？","How does a message travel through the deep?",
      "歌声穿过海水，远方另一头鲸用歌声回应。","The song crosses the water and a second whale answers."],
    ["深海","deep-sea","一头鲸在平行水纹间缓慢游动。","A lone whale drifts between parallel waves."],
    ["歌声","song","从鲸所在的一侧放出扩散的声圈。","Expand sound rings from the whale’s side of the frame."],
    ["回应","answers","另一侧出现第二组声圈和反向鲸影。","Answer with rings from the other side and a reversed silhouette."]],
  market:[
    ["一条沉睡的街是怎么醒来的？","How does a sleeping street wake up?"],
    ["推开了门","door opens","第一扇店门向侧面滑开。","Slide the first shop door open."],
    ["一盏接一盏","one by one","让一串灯笼依次亮起。","Light a row of lanterns in sequence."],
    ["市集","market","切到摊位前，柜台上逐个摆满货物。","Move in to the stall and fill the counter with goods."]],
  focus:[
    ["一滴水落下后留下什么？","What remains after a drop falls?",
      "水滴落下，留下从落点向外散开的涟漪。","The falling drop leaves ripples spreading from the point of contact."],
    ["一滴","drop","叶面出现一颗带高光的水珠。","A single glinting bead forms on the leaf."],
    ["落下","falls","水滴沿画面中线落向水平线。","Follow the drop down the centre towards the waterline."],
    ["散开","Ripples","从落点展开一圈圈椭圆波纹。","Expand elliptical rings from the point of contact."]],
  signal:[
    ["手机怎样从报时信号找到位置？","How can time signals locate a phone?",
      "信号传播时间给出距离估计，多颗卫星的测距结果一起用于定位。","Travel time gives a distance estimate. Combining several satellite measurements gives a position."],
    ["卫星报时","timestamps","从卫星下方逐条描出信号弧线。","Trace signal arcs beneath the satellite."],
    ["估算距离","distance","沿发射端与手机的连线标出时钟。","Bring up a clock beside the path to the phone."],
    ["解算位置","position","多个测距圆交汇，亮点标出交点，保留示意标识。","Mark the shared intersection and retain the schematic label."]],
  fraction:[
    ["切法变了，涂色面积也会变吗？","Do different cuts change the shaded area?"],
    ["四份","four equal parts","从圆心向外画线，把同一个圆等分。","Draw radii to divide a single disc evenly."],
    ["两份","two pieces","用同一种颜色标出选中的扇形，写出分数。","Highlight the selected sectors and show their fraction."],
    ["一半","one half","并排放置两个等大的圆，对齐涂色区域和等号。","Compare the shaded sectors on equal discs across an equals sign."]],

  reel:[
    ["一张旧车票把人带回了哪里？","Where does the old ticket take us?"],
    ["旧车票","ticket","让带齿孔的车票斜着进入暖光。","Bring the ticket into warm light at a tilt."],
    ["最后一座山","last ridge","列车横穿高架桥，山影在后面错速滑过。","The train crosses the viaduct against sliding ridges."],
    ["海","sea","让山影让位给明亮的海面和一条小帆船。","Replace the ridges with open water and a sailboat."]],
  glitch:[
    ["接通信号的瞬间是什么样的？","What marks the instant we go live?",
      "错位的字层合拢，开场标题变得清晰。","The split lettering locks together into the opening title."],
    ["信号","live feed","两层错位的字在扫描线上靠拢。","Two offset type layers converge across a scan line."],
    ["打破","Break","斜条冲进放射线中央，打断原来的网格。","Interrupt the grid with a tilted banner over radial rays."],
    ["开场","Showtime","标题回正，箭头沿下缘移动。","Settle the title upright with moving arrows below."]],
  liquid:[
    ["流动的色块怎样组成一张海报？","How do moving colours become a poster?",
      "相遇的色块在展览标题周围排成一圈。","The moving colours gather into a ring around the exhibition title."],
    ["色彩","colour","让彩色光场在网格后面交错移动。","Move pools of light behind the grid."],
    ["相遇","meet","圆形和圆角方块从不同方向交叠。","Overlap a disc and a rounded square from opposite sides."],
    ["设计周","design week","把颜色排列成环，围住展览标题。","Ring the exhibition title with coloured bars."]],
  soda:[
    ["开罐后，桃子的清凉感从哪里来？","What makes a can of peach soda feel refreshing?",
      "开罐的气泡接上冰块，落到冰镇饮用的提示。","Follow the bubbles from the can to ice and the serving tip."],
    ["开罐","crack open","在放射线中央弹出倾斜的饮料罐。","Pop the tilted can into the centre of a burst."],
    ["气泡","bubbles","放大罐体细节，让一串气泡上浮。","Move in on the can as bubbles float upwards."],
    ["冰一下","chilled","冰块逐一落位，旁边保留饮用提示。","Settle the ice cubes beside the serving cue."]],
  lens:[
    ["镜片里的光怎样变成一张照片？","What lies behind the front glass?",
      "光穿过一层层镜片，按下快门，留下风景照。","Light passes through the lens elements and a shutter press captures the landscape."],
    ["靠近","closer","推向镜头正面，反光扫过光圈。","Move towards the front element as highlights cross the iris."],
    ["镜片","layers of glass","将三片透镜沿水平方向分开排列。","Separate three elements along the optical axis."],
    ["快门","Press","让一张带白边的风景照斜着落入画面。","Land a tilted landscape print with a white border."]],
  tempo:[
    ["文字能跳出怎样的节拍？","How can type carry a beat?",
      "斜条带出动势，竖条打出节拍，最后围住大字。","Diagonal strips set the pace, vertical bars mark the beat and a ring frames the final word."],
    ["别停下","moving","斜条交叉穿过放射状底纹。","Cross diagonal strips over a radial pattern."],
    ["节拍","rhythm","竖条按次序进入，横向标题弹到中央。","Stagger vertical bars behind a bouncing headline."],
    ["大一点","bigger","将节奏条排成圆环，留出居中的大字。","Arrange the bars in a ring around the final type."]],
  voyage:[
    ["一个念头怎样飞向远方？","How does an idea take flight?",
      "写下念头的纸折成飞机，沿着折痕指向的方向飞出去。","The page bearing the idea becomes a plane and follows its folds into the sky."],
    ["念头","idea","让一张纸浮现，逐行写下线条。","Bring in one sheet and draw lines across it."],
    ["折痕","fold","将纸转成菱形，描出相交的折线。","Show the paper as a diamond with crossed creases."],
    ["出发","together","沿弧线放飞同色纸飞机，山峦向后退去。","Send the folded plane along a curve past moving hills."]],
  rings:[
    ["怎样分开看三项运动进度？","How can we read three activities separately?"],
    ["三个圆环","ring","三个同心圆弧依次展开，颜色对应下方数值。","Draw three nested arcs keyed to the colours below."],
    ["展开","Unroll","把三圈展开成同一起点的进度条。","Unroll the rings into three bars with a common origin."],
    ["缺口","smaller gap","把三个环分开放置，分别显示百分比。","Separate the three rings and label each percentage."]],
  compare:[
    ["怎么读出两条线在同一时刻的差？","How do you read the gap between two series at one instant?"],
    ["方向","direction","把两条不同颜色的线画在同一张网格上。","Trace both coloured series against one grid."],
    ["相交","cross","放大交点，以圆点和垂线标出重合的位置。","Magnify the crossing and mark it with a dot and a vertical guide."],
    ["竖向距离","vertical gap","在对齐的两个端点旁标出竖直括号。","Bracket the vertical distance between aligned endpoints."]],
  inbox:[
    ["一条消息如何变成周末计划？","How does one message become a weekend plan?",
      "朋友接连回复，周末就一起去露营。","The replies turn into a weekend camping trip."],
    ["手机亮了","lights up","在渐变背景上弹出第一张通知卡。","Lift the first notification into view."],
    ["一个接一个","one after another","保留第一条消息，再叠上两条回复。","Keep the first card and stack two replies."],
    ["计划","weekend","切到月亮升起的营地，搭起亮色帐篷。","Reveal a bright tent beneath the rising moon."]],
  gauge:[
    ["各阶段的进度读数有什么变化？","How do the readings change across stages?"],
    ["24%","24%","在三个节点上方标出起始读数。","Show the first reading above three checkpoints."],
    ["56%","56%","用仪表弧和中央数字显示中间读数。","Read the middle value on a graduated dial."],
    ["83%","83%","同一基线上的三根柱子按阶段排列。","Place all three stage bars on one baseline."]],
  ranked:[
    ["哪些项目的得分最高？","Which entries have the highest score?"],
    ["得分最高","scores highest","用三张卡片展示 A、B、C 和原始得分。","Show A, B and C with their original scores."],
    ["从高到低","high to low","沿同一起点按得分降序排列横条。","Rank the bars by score from a common baseline."],
    ["92%","92%","保留字母和分数，按排序放到领奖台上。","Carry letters and scores onto the podium in sorted order."]],

  "sky-light":[
    ["为什么背对太阳也能看见蓝天？","Why is the sky blue even away from the Sun?",
      "空气分子更容易把蓝光散向四周，背对太阳也能看到蓝光。","Air scatters blue light more strongly, so it reaches us even away from the Sun."],
    ["许多颜色","many colours","同一束阳光穿过棱镜，分成多种颜色。","Split one beam into several colours through a prism."],
    ["散向四周","scatter","红线直行，蓝色箭头从分子周围散开。","Keep the red line straight as blue arrows fan out from a molecule."],
    ["蓝光","blue light","转到山间仰视，箭头指向云间蓝色天空。","Look past the hills towards the blue sky between clouds."]],
  "sound-return":[
    ["为什么喊一声却能听到两声？","Why can a single call be heard twice?",
      "声波遇墙反射，返回得足够晚，就能听出第二声。","A reflected wave that returns late enough is heard as a separate sound."],
    ["传播","travels","让弧形波纹从声源向墙移动。","Move wavefronts from the source towards a wall."],
    ["反射","reflects","沿折线路径跟到墙面，再沿另一条边返回。","Trace the incoming and reflected paths at the wall."],
    ["第二声","second sound","把原声与回声的波形分开，括出中间的间隔。","Bracket the delay between the two waveforms."]],
  "night-cycle":[
    ["月牙是不是缩小的月球？","Is a crescent a smaller Moon?"],
    ["没有缩小","not shrunk","沿月牙外侧保留完整的圆形暗面。","Keep the entire dark disc visible around the crescent."],
    ["半个月球","half","从同一侧射入平行光，标出半边亮面。","Direct parallel rays at the half-lit disc."],
    ["亮面","portions lit","在轨道位置下方并排比较几种月相。","Compare phases below the orbital positions."]],
  "chip-lanes":[
    ["一帧游戏画面里，两种芯片怎样分工？","How do two processors share the work of a game frame?",
      "CPU 通常处理输入和逻辑，GPU 适合并行计算大量相似像素。","The CPU typically handles input and logic while the GPU computes many similar pixels in parallel."],
    ["两种不同的工作","different kinds","沿芯片四周点亮引脚和连线。","Trace the pins and connections around the chip."],
    ["CPU","CPU","让一个信号按顺序通过三个处理节点。","Move a single signal through three processing stages."],
    ["并行","parallel","并排铺开多条通向像素格的线路。","Fan out several paths to a grid of pixels."]],
  "wifi-room":[
    ["把路由器移出柜子有什么用？","Why move the router out of the cabinet?",
      "移出柜子可以少一道阻挡，换到常用区域附近再实测。","Moving out of the cabinet removes one obstacle. Measure again near the devices."],
    ["隔着墙","Walls","在路由器和接收设备之间画出一堵墙。","Place a wall between router and receiver."],
    ["柜子","cabinet","把路由器框在柜门和柜壁之间。","Enclose the router behind the cabinet door."],
    ["开阔","open spot","在户型俯视图中对照设备位置和信号圈。","Compare placement and signal rings on a floor plan."]],
  "lens-stop":[
    ["光圈值越小，画面为什么反而越亮？","Why does a lower f-number brighten the image?"],
    ["固定","fixed","用刻度环围住镜头，突出中央开口。","Frame the lens opening with a graduated ring."],
    ["收小","smaller opening","沿两条光路描出中间狭窄的开口。","Trace two rays through a narrow opening."],
    ["更亮","brightens","把暗图和亮图并排放在相同大小的框内。","Compare dark and bright views in equal frames."]],
  "teach-back":[
    ["怎样找出自己还没弄懂的部分？","How do you find a gap in your understanding?",
      "用自己的话复述，圈出卡住的地方，查清后换个例子再讲。","Retell the idea, mark where you stumble and try a different example after checking the gap."],
    ["合上书","Close the book","只留下合拢的书和封面的灯泡。","Show the closed book with a bulb on its cover."],
    ["画个圈","Circle","回到打开的书，在灯泡周围画圈并标问号。","Circle the bulb over the open book and add a question mark."],
    ["朋友","friend","让两张脸相对，在对话框里写下勾号。","Face two people towards a checked speech bubble."]],
  "priority-map":[
    ["待办很多时先选哪一件？","Which task should come first?"],
    ["写在纸上","separate note","不同颜色的便签逐张出现。","Bring in differently coloured notes."],
    ["四格","four boxes","两条轴线交叉，让便签分散到四格中。","Draw two axes and distribute the notes across four quadrants."],
    ["第一件","one task","把选定的便签单独放大并圈出来。","Enlarge and circle one selected note."]],
  "decision-tree":[
    ["评论里的哪个问题值得拍？","Which question from the comments should become a video?"],
    ["评论区","comments","将几个问题框纵向排开。","Stack the incoming questions vertically."],
    ["演示","example","画出两个分支，划掉其中一个选择。","Draw two branches and cross out one option."],
    ["主题","next episode","保留一个播放框，在右下角打勾。","Keep one player and check its lower corner."]],
  "cold-brew":[
    ["刚泡的咖啡怎么又凉了？","Why is the fresh coffee cold again?",
      "本来只想回一条消息，回过神来热咖啡已经凉了。","One quick reply turned into a stream of messages and a cold cup."],
    ["趁热喝","hot","用分格并列咖啡杯和期待的表情。","Pair a coffee cup with an eager face."],
    ["一条消息","one reply","推到手机特写，消息框接连出现。","Cut to a phone filling with messages."],
    ["凉了","cold again","用冷色背景和失望的表情接回杯子。","Return to the cup against a cold backdrop and a frown."]],
  "snooze-loop":[
    ["第三次响起的还是闹钟吗？","Is that third ring another alarm?"],
    ["稍后提醒","snooze","把闹钟和闭眼的脸分放在两格里。","Pair the alarm clock with a sleeping face."],
    ["眯一会儿","nap","让被子轻轻起伏，眼睛仍闭着。","Keep the eyes shut as the blanket rises and falls."],
    ["同事","colleague","手机出现在突然惊醒的脸旁边。","Reveal the phone beside a startled face."]],
  "rain-date":[
    ["没带伞，楼下却下雨了，怎么办？","What happens when the rain catches you without an umbrella?"],
    ["伞","umbrella","用伞的图标和人物表情交代出门前的选择。","Pair the umbrella symbol with the character’s expression."],
    ["雨","rain","切到屋檐下的惊讶表情，画面落下雨点。","Cut to a surprised face under the awning in falling rain."],
    ["一起走","together","让同一把伞同时罩住两个人。","Frame both people under one umbrella."]],
  "stick-timer":[
    ["任务太多，怎么迈出第一步？","How can you start an overwhelming task?",
      "只给第一行留两分钟，计时结束时，他已经写下去了。","Give the first line two minutes. When the timer rings, he is already writing."],
    ["拖到明天","tomorrow","桌前的人停在计时器下方。","Hold on the seated figure beneath the timer."],
    ["两分钟","two minutes","切到计时器特写，突出两分钟读数。","Move in on the two-minute timer."],
    ["往下写","still writing","铅笔在纸上继续摆动，留下书写的线条。","Keep the pencil moving over the lined page."]],
  "stick-summit":[
    ["终点太远时，眼睛该看哪里？","Where do you look when the finish feels too far away?",
      "先盯住下一级台阶，再回头看走过的路。","Focus on the next step, then look back at how far you came."],
    ["终点","finish","从山脚仰望远处的旗帜。","Look up at a distant flag from the foot of the hill."],
    ["下一级台阶","next step","切近鞋底与下一级石阶接触的位置。","Move close to the boot landing on the next step."],
    ["脚下","below","从高处回望山谷和来路。","Look down the path into the valley."]],
  "stick-team":[
    ["一个人推不动的箱子怎么搬？","How can they move a box that will not budge?"],
    ["纹丝不动","not budge","让手臂来回用力，箱底仍贴着地面。","Move the pushing arms while the box stays grounded."],
    ["各站一边","other side","两个人从相反方向靠近同一个箱子。","Approach the box from opposite sides."],
    ["一起抬","lift","两边手臂同步抬起，箱底离开地线。","Raise both arms together and lift the box clear of the baseline."]],

  "rain-loop":[
    ["河里的水怎么又变成了雨？","How does river water return as rain?",
      "水蒸发后，水汽冷却凝结成小水滴，水滴长大后落回河流。","Water evaporates, cools and condenses into droplets that grow and fall back as rain."],
    ["蒸发","evaporates","太阳下的水面升起几条向上的箭头。","Raise arrows from the sunlit water."],
    ["小水滴","droplets","拉近云层，显出大小不同的水滴。","Move into the cloud to reveal droplets of different sizes."],
    ["落下来","rain","雨线向下，水面激起一圈圈涟漪。","Drop rain onto the water and spread ripples."]],
  "bent-straw":[
    ["杯里的吸管真的折了吗？","Is the straw in the glass really bent?"],
    ["水面","waterline","水线上下两段吸管看起来错开了。","Offset the two sections at the waterline."],
    ["方向发生改变","changes direction","贴近交界面，沿光线描出转折点。","Zoom in and trace the bend in the ray at the boundary."],
    ["直的","straight","让完整的直吸管离开杯子，旁边出现勾号。","Lift the straight straw clear of the glass beside a check mark."]],
  "day-turn":[
    ["同一个城市怎么从白天走到夜晚？","How does the same city pass from day to night?",
      "地球自转让城市进入背光面，街灯便在暗下来的天色里亮起。","Earth’s rotation takes the city into shadow and the lights come on."],
    ["朝向","facing","在太阳旁边标出地球上的城市位置。","Mark the location of the city on Earth beside the Sun."],
    ["背光面","shadow","同一亮点越过明暗分界进入暗面。","Move the city marker across the boundary into shadow."],
    ["亮起","blink on","切到夜空下的楼群，窗灯逐排亮起。","Cut to the skyline and light up the windows in sequence."]],
  "refresh-rate":[
    ["屏幕刷新更快就能看到更多动作吗？","Does a faster display always show more motion?"],
    ["小球","ball","沿屏幕里的几个采样点移动小球。","Move a ball past sampled positions on the display."],
    ["同一秒","per second","一根竖线同时扫过疏密不同的两排位置点。","Sweep a common guide over two rows of samples with different spacing."],
    ["片源","source","把片源拆成上下两组画格，对照球的位置。","Compare ball positions in two rows of source frames."]],
  "noise-mix":[
    ["两条声波相加，能不能变安静？","Can adding two waves produce silence?",
      "振幅相同、相位相反的两条波，在这个理想示例中恰好抵消。","Equal waves in opposite phase cancel in this ideal example."],
    ["波峰","peaks","用竖直游标扫过一条波的波峰。","Sweep a guide over the peaks of one wave."],
    ["相位相反","opposite phase","上下对照两条形状相反的波。","Stack two inverted waveforms for comparison."],
    ["抵消","cancel","两条波移向同一基线，最后显出平线和零。","Bring both waves together, then reveal a flat line and zero."]],
  "pixel-macro":[
    ["屏幕上的一个色点里有什么？","What is inside one point of colour on screen?"],
    ["一格格","stepped edges","放大红心的阶梯边缘，露出方格。","Enlarge the stepped squares along the heart."],
    ["像素排列","pixel layout","依次排出标有 R、G、B 的三条色块。","Reveal three stripes labelled R, G and B."],
    ["形成不同颜色","make colours","三条线从原色圆点汇向同一个混色圆。","Converge three primary-colour paths on one mixed disc."]],
  "opening-hook":[
    ["口播开头怎样让人知道看下去的理由？","What gives a viewer a reason to keep watching?",
      "开场先提观众遇到的问题，再展示解决后的画面。","Open on the viewer’s question and give a glimpse of the result."],
    ["划掉","Cross out","在开场对白上划一条斜线。","Strike through the opening speech bubble."],
    ["问题","question","用彩色问号气泡替换成段文字。","Replace the lines of copy with question bubbles."],
    ["画面","result","露出带播放键的预览图，提示接下来能看到什么。","Reveal the preview image behind a play button."]],
  "time-box":[
    ["零碎事务里怎样留出写稿的时间？","How can a busy calendar make room for a draft?",
      "把零碎任务合在一个时段，给初稿留出连续的时间。","Group small jobs into one slot to leave uninterrupted time for the draft."],
    ["填满","fill","在日历格子里铺满不同颜色的任务。","Scatter coloured tasks across the calendar."],
    ["同一个时段","one slot","将任务聚成连续色条，显出留白时段。","Group tasks into solid blocks and reveal an open slot."],
    ["脚本初稿","first draft","把空档接到一页文稿，铅笔落到纸上。","Cut from the open slot to a pencil over a manuscript."]],
  "post-check":[
    ["发布前要检查哪些容易漏掉的细节？","What needs checking before a video goes live?",
      "静音看字幕，戴耳机听混音，缩小封面检查标题。","Read the captions on mute, listen to the mix and check the title at thumbnail size."],
    ["字幕","caption","在预览框底部单独显出字幕条。","Reveal the caption strip at the bottom of the preview."],
    ["耳机","headphones","让波形在左右耳罩之间起伏。","Pulse a waveform between the earcups."],
    ["缩小","Shrink","把封面和标题缩成卡片，留出检查空间。","Isolate the small cover and its headline as a card."]],
  "box-comic":[
    ["这份快递最后归谁了？","Who really got the delivery?"],
    ["快递","parcel","让包裹出现在放射线中央。","Introduce the parcel in a burst of lines."],
    ["拿出来","unpack","让里面的礼物向上移出纸箱。","Lift the wrapped item out of the carton."],
    ["猫","cat","从空箱边缘露出猫脸，停在特写。","Reveal the cat above the carton rim and hold the close-up."]],
  "cat-call":[
    ["明明关了麦，谁在会上发言？","Who spoke after the microphone was muted?"],
    ["开会","mute","先让参会者逐格进入会议画面。","Bring participants into the meeting grid one by one."],
    ["爪子","paw","猫爪按下键盘再弹起。","Drop a paw onto the keyboard and lift it again."],
    ["我家猫","my cat","猫脸占满发言框，下方音量条跟着跳动。","Fill the speaker view with the cat above bouncing voice bars."]],
  "last-percent":[
    ["电量告急，找到插座就够了吗？","Will finding a socket save the last bit of battery?"],
    ["最后一格电","nearly flat","放大手机上的 1% 和旁边的惊叹号。","Enlarge the phone’s 1% reading beside an exclamation mark."],
    ["插座","socket","把插座放到旋转的放射线中心。","Put the socket at the centre of rotating rays."],
    ["充电线","cable","切到手提袋，缺失物的位置弹出问号。","Cut to the bag and pop a question mark where the cable should be."]],
  "stick-hurdle":[
    ["怎样跨过一整堵高墙？","How can the figure get past a high wall?"],
    ["这堵墙","wall","把人物和竖叠的方块放在同一条地线上。","Stand the figure and stacked blocks on one baseline."],
    ["拆成","smaller pieces","把竖墙拆成单独的方块。","Separate the wall into individual blocks."],
    ["跨一块","gets across","把方块放平，人物沿弧线跳到另一侧。","Lay the blocks flat and leap over them in an arc."]],
  "stick-balance":[
    ["不换人，跷跷板怎么恢复平衡？","How can the same riders balance the seesaw?",
      "较低一端的人朝支点移动，直到木板恢复水平。","Move the lower rider towards the pivot until the board balances."],
    ["沉了下去","drops","让两人分坐在倾斜木板两端。","Seat one person on each end of the tilted plank."],
    ["往中间挪","moves inward","低端的人沿木板向支点移动。","Slide the lower rider towards the pivot."],
    ["平了","balances","以支点为参照，展示水平的木板。","Hold the plank level over the pivot."]],
  "stick-detour":[
    ["不踩进水坑，还能到终点吗？","Can the walker reach the finish with dry shoes?",
      "沿水坑边绕半圈，鞋子干着，也到了终点。","Walk around the edge and reach the flag with dry shoes."],
    ["水坑","puddle","人物在蓝色水坑前停下，头顶弹出问号。","Stop at the blue puddle beneath a question mark."],
    ["绕了半圈","little arc","沿水坑外缘依次留下半圈脚印。","Reveal an arc of footprints around the edge."],
    ["终点","finish line","接回地面视角，人物迈向终点旗。","Return to ground level as the walker approaches the flag."]],

  "prompt-stack":[
    ["怎样把一句纸船提示词写得更具体？","How can a paper boat prompt become more specific?",
      "先定纸船，再放进湖面，最后让侧光照出折痕。","Choose the boat, place it on the lake and use side light to reveal its folds."],
    ["橙色的纸船","orange paper boat","在空白画框中只放一只橙色纸船。","Isolate the orange boat in an empty frame."],
    ["湖面","quiet lake","保留纸船轮廓，在山和水之间横移。","Drift the same silhouette across a mountain lake."],
    ["侧光","light from the side","在船的一侧加上光源，突出船身折面。","Add light from one side to bring out the folded planes."]],
  "story-panels":[
    ["开门见海，怎样让观众先期待再看见？","How can opening a door build anticipation for a sea view?",
      "先看小屋，再靠近门把手，等门打开才让海面占满画幅。","Establish the cabin, move to the handle and save the sea for the open door."],
    ["开门见海","opening a door","先在外景框中露出小屋和门。","Establish the cabin and its doorway in a wide frame."],
    ["门把手","handle","切到门把手转动的特写。","Cut close to the turning door handle."],
    ["海面","water","让海面取代门板，占满原画框。","Fill the former doorway with water."]],
  "palette-lock":[
    ["怎样发现一组图里哪张偏色？","How can you spot an inconsistent palette?"],
    ["三种颜色","three colours","从第一张图旁边依次显出三个色样。","Reveal three swatches beside the reference image."],
    ["强调色","accent","在并列的图形中重复同一种强调色。","Repeat the accent across neighbouring shapes."],
    ["并排看","Line up","对齐三张画面，在下方打勾。","Align the three pictures above a check mark."]],
  "voice-cue":[
    ["怎样让一句话的停顿落在画面切换处？","How can a spoken pause match a cut?"],
    ["两个意思","two ideas","游标扫过两段不同颜色的波形。","Sweep a cursor across two coloured waveforms."],
    ["断句","Split","把波形拉开，在间隔中放入暂停标记。","Separate the waveforms around a pause symbol."],
    ["对齐","Align","竖线穿过两个画面的接缝和下方波形分界。","Align the cut and the waveform boundary on one vertical line."]],
  "local-fix":[
    ["只换气球颜色，怎么确认背景没变？","How can a single colour edit leave the background intact?"],
    ["气球","balloon","沿右侧气球的边缘标出选区。","Outline the balloon on the right."],
    ["橙色","orange","让蓝色球面逐渐被橙色覆盖。","Fade orange over the blue balloon."],
    ["对比","Compare","把改色前后的两幅天空并排放在一起。","Compare both skies side by side with different balloons."]],
  "thirds-frame":[
    ["人物向右看时，哪一侧需要留空间？","Where should a right-facing subject have room to look?"],
    ["正中","centre","用九宫格定位居中的人物。","Locate the centred subject on a thirds grid."],
    ["往右看","look right","靠近眼睛，突出视线方向。","Cut to the eye and follow the gaze."],
    ["左边","Move left","回到同一网格，人物靠左，右边留白。","Return to the grid with the subject left and space to the right."]],
  "match-cut":[
    ["杯口怎样自然地切成车轮？","How can a cup rim cut smoothly to a wheel?",
      "让杯口与车轮的圆心对齐，再把运动接到转动的轮辐上。","Align the rim with the hub, then carry the movement into the spinning spokes."],
    ["正圆","directly above","俯视杯口，固定圆心和半径。","Frame the cup from above and hold the rim steady."],
    ["重合","Align","让轮辐和杯口的圆心重合。","Slide the wheel until its hub coincides with the rim centre."],
    ["转起来","spin","保持轮心不动，让轮辐延续旋转。","Keep the hub fixed as the spokes spin."]],
  "window-light":[
    ["怎样给瓶子的暗面补光？","How can the shaded side of a bottle be filled in?"],
    ["正面打光","front light","在取景框里对照瓶子和短阴影。","Frame the bottle with its short shadow."],
    ["左边","lamp left","切到布光示意，沿箭头看光源位置。","Use the lighting diagram to follow the source position."],
    ["白纸","white paper","回到原机位，在瓶子右侧立起反光板。","Return to the bottle and place a reflector on the right."]],
  "sound-bridge":[
    ["海边还没出现，怎么先让人感到海浪？","How can the beach arrive before the picture changes?",
      "在室内画面结束前先放进海浪声，让它延续到海边。","Start the surf while still inside and carry it through the cut to the beach."],
    ["屋里","indoors","让声波先出现在室内窗格前。","Show a waveform inside the window frame."],
    ["往前拉","earlier","在两幅画面下方，把音轨向切点左侧移动。","Slide the sound strip to the left of the cut below the two frames."],
    ["连起来","connects","把音轨的波形接成海面上的起伏线条。","Echo the shape of the sound strip in the rolling surf."]],
  "beat-edit":[
    ["如何把动作对准鼓点？","How do you land an action on the beat?",
      "在时间轴标出重拍，让动作帧落在其中一个标记上。","Mark strong beats on the timeline and align an action frame with one of them."],
    ["鼓点","drums","让唱片在唱针下方转动。","Spin a record under the stylus."],
    ["做标记","Mark","沿音频波形逐个画出节拍标记。","Mark successive beats along the waveform."],
    ["重拍","action","用竖直红线锁定中间的动作帧。","Pin the middle action frame with a red line."]],
  "walk-map":[
    ["从小桥出发，这条散步路线怎么走回河边？","How does this walk loop back to the river?"],
    ["小桥","bridge","在街区地图上描出出发路线。","Trace the start of the walk across the street map."],
    ["小巷","side street","由俯视图切到巷口，两侧墙面向远处收拢。","Cut into the alley with walls converging in perspective."],
    ["河边","river","让夕阳和流动的水纹重新占满画面。","Return to moving water in the evening light."]],
  "food-diary":[
    ["来不及拍照的那碗面还剩什么？","What is left by the time the camera comes out?"],
    ["街角","corner","从条纹雨棚下弹出面馆招牌。","Reveal the noodle sign below a striped awning."],
    ["热气","Steam","筷子挑起面条，两侧热气上升。","Show the noodles between chopsticks and rising steam."],
    ["一根葱","scallion","俯视空碗，碗底只出现一个绿色葱圈。","Look down at the empty bowl with a single green ring."]],
  "rail-window":[
    ["怎样从一扇车窗看出一天的路程？","How can one train window show a whole day passing?",
      "从晨光中的树影看到夜里的窗灯，车也到站了。","The morning trees give way to lit windows as the train arrives at night."],
    ["靠窗","window seat","用圆角窗框圈住清晨的风景。","Frame the morning landscape in a rounded window."],
    ["一闪而过","Trees fly past","近处树木迅速掠过，远山留在原处。","Sweep nearby trees past the still mountain ridges."],
    ["灯火","Lights","切到楼宇窗灯点亮，列车横向入站。","Light up the city windows as the train slides into view."]],
  "mountain-time":[
    ["日出时山谷哪里先亮？","Where does sunlight first touch the valley?",
      "光先落在最高的山尖，随后才照亮整片山谷。","The highest peak catches the light before the rest of the valley."],
    ["蓝色","blue","让星点留在蓝色山脊上方。","Hold the stars above the blue ridge."],
    ["山尖","tallest peak","只在最高的山尖显出浅色亮斑。","Reveal a pale highlight just on the highest peak."],
    ["整片山谷","whole valley","退回全景，暖色铺到远山与近处树丛之间。","Pull back to a warm landscape between ridges and trees."]],
  "stamp-book":[
    ["怎样用一页手账记住那天的车站？","How can a journal page bring back one day at the station?",
      "票根、印章和一句关于风的笔记，记住了那天的车站。","A ticket, a stamp and one line about the wind bring the station back."],
    ["旧车票","ticket","先显出带编号和齿线的车票。","Reveal a numbered ticket with a perforation line."],
    ["印章","stamp","印章向下压，留下圆形山景印记。","Press the stamp down and reveal a circular mountain print."],
    ["记下一句话","one line","左页保留票根，右页的印记下补上笔记线。","Keep the ticket on the left and add lines beneath the stamp on the right."]],
};
