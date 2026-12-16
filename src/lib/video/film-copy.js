// Original, editable narration scripts, separate from short on-screen labels.
// No synthesized voice or prior permission is bundled into a remix.
const narration={
  song:[
    ["把年份停在一〇五〇年。当时只有一个王朝吗？","Pause in ten fifty. Was there just one dynasty?"],
    ["北宋、辽和西夏，正处在同一段历史中。","Song, Liao and Western Xia all existed together."],
    ["竖线穿过三条时间带。读历史，也要看见并存。","One date crosses all three timelines. History can run in parallel."],
  ],
  waves:[
    ["耳机怎么挡住低沉的轰鸣声？","How do headphones quiet a low rumble?"],
    ["麦克风拾音，耳机发出反相声波。","The mic listens. The speaker sends an opposite wave."],
    ["波峰遇到波谷，噪声就减弱了。","Peaks meet troughs, reducing the noise."],
  ],
  citrus:[
    ["把夏天，切成一片。","Slice into summer."],["听，气泡醒了。","Hear the bubbles wake up."],["一口鲜橙，刚刚好。","A sip of orange sunshine."],
  ],
  rain:[
    ["放学铃响，雨也来了。","The bell rang. So did the rain."],["我躲进屋檐，等雨停。","I waited under the eaves."],["一把伞靠过来。一起走吧！","An umbrella appeared. Walk with me?"],
  ],
  pulse:[
    ["这十二组用电量，最高和最低差多少？","How far apart are these twelve readings?"],["第十组最高，用了 302 千瓦时。","Group ten peaks at 302 kilowatt-hours."],["减去最低的 65，相差 237 千瓦时。","Subtract the low of 65. The gap is 237 kilowatt-hours."],
  ],
  reef:[
    ["海底的这片花园，种的不是花。","This underwater garden grows no flowers."],["仔细看，珊瑚虫会伸出触手捕食。","Look closely. A polyp reaches out to catch food."],["许多小小的珊瑚虫，共同组成群体。","Many tiny polyps live together as a colony."],
  ],
  exposure:[
    ["镜头里，藏着一扇调光的门。","A lens hides an adjustable doorway."],["叶片向外退，开口就变大。","The blades retract, opening the aperture."],["时间相同，开口越大，进光越多。","In equal time, a wider opening admits more light."],
  ],
  loom:[
    ["从一根丝线开始。","Start with a thread."],["每次相遇，都有回响。","Every crossing echoes."],["一缕，织成一朵花。","One thread becomes a flower."],
  ],
  route:[
    ["从长安西行，商旅走的路并不相同。","West of Chang’an, merchants took different roads."],["有水源的绿洲，串起一站又一站。","Oases linked stops along the way."],["所谓丝路，更像一张往来的网络。","The Silk Road was a network of routes."],
  ],
  coffee:[
    ["深焙可可，慢慢融开。","Roasted cocoa melts slowly."],["热气带着香味升起来。","Steam carries the aroma."],["这一刻，只留给自己。","Keep this moment for yourself."],
  ],
  lunar:[
    ["月亮没有变形。它反射着太阳的光。","The Moon stays round. It reflects sunlight."],["随着月球绕地球运行，我们看到的亮面在改变。","As it orbits Earth, we see different portions of its lit side."],["从新月到满月，再回到新月，这就是月相。","New Moon to full Moon and back again. Those are lunar phases."],
  ],
  garden:[
    ["我把一粒种子埋进星球。","I planted a tiny seed."],["一场小雨，敲开了它的门。","Rain knocked on its door."],["第二天，整颗星球都绿了。","By morning, the planet was green."],
  ],
  launch:[
    ["进入轨道，不只要飞得高。","Orbit takes more than altitude."],["火箭转向，增加水平速度。","The rocket turns, gaining sideways speed."],["速度合适，就能绕地球飞行。","At the right speed, it circles Earth."],
  ],
  whale:[
    ["深海里，一封信没有文字。","A deep-sea letter has no words."],["它化作歌声，穿过层层海水。","A song travels through the water."],["远方，传来另一头鲸的回应。","Another whale answers from afar."],
  ],
  market:[
    ["天还没亮，巷口有人推开了门。","Before dawn, the first door opens."],["一盏接一盏，灯火照亮长街。","Lanterns light the street, one by one."],["一声叫卖，叫醒了整座市集。","One vendor wakes the market."],
  ],
  focus:[
    ["一点光，凝成一滴。","Light gathers in a drop."],["轻轻落下。","It falls softly."],["一圈一圈，慢慢散开。","Ripples drift away."],
  ],
  signal:[
    ["手机怎么知道自己在哪儿？先听卫星报时。","How does your phone locate itself? Satellites send timestamps."],["信号传播的时间，能用来估算距离。","Travel time helps estimate the distance."],["接收机综合多颗卫星的信号，解算位置。","The receiver combines signals from several satellites to find its position."],
  ],
  fraction:[
    ["把一个圆平均切成四份，每份就是四分之一。","Cut the circle into four equal parts. Each is a quarter."],["拿出其中两份，合在一起是四分之二。","Take two pieces. Together they make two quarters."],["它们刚好铺满半个圆，所以四分之二等于一半。","They cover half the circle. Two quarters equal one half."],
  ],
};
export function spokenBeat(id,i,zh) {return narration[id]?.[i]?.[zh?0:1];}
