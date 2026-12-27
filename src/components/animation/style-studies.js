// Demonstration copy lives only in the picker. The production compiler never
// imports a topic, example date, route or number from these studies.
import {renderStyleScene,sceneProgram} from "../../lib/video/style-scenes/index.js";
import {styleArtwork} from "../../lib/video/style-art.js";
import {at,box,createStage,paperGrain,serif,text} from "../../lib/video/style-scenes/stage.js";

// Gallery illustrations are deliberately unavailable to the film compiler.
function previewPlate(s) {
  const {id,w,h,k,a,p,items,tall,focus,caption,enter,move,finish}=s;
  const art=styleArtwork(id,{paper:p,ink:k,accent:a});
  if (!art) return null;
  const offset=tall?w*.5:w*.67,y=tall?h*.404:h*.505,scale=tall?3.42:3.92;
  const ink=id==="print" || id==="tactile",pulse=id==="stamp";
  const base=`<g fill="none">${art.base}</g>`;
  const active=move("detail",`<g fill="none">${art.actor}</g>`,.05,.74,
    pulse?{scale:2,opacity:0}:ink?{x:-19,rotate:-7}:{scale:.79,y:12},{scale:1,x:0,y:0,rotate:0,opacity:1},80,45);
  let body=box(0,0,w,h,"url(#wash)")+(ink?paperGrain(w,h):"")+
    at(offset,y,at(-80,-45,base+active),scale)+caption(39,tall?114:131,tall?w*.86:w*.35,k,tall?49:54,ink?serif:undefined);
  const shown=items.length<=3?items:[items[focus]];
  shown.forEach((row,i)=>{
    const x=tall?w*.5:43,ty=tall?h*.637:h*.374,anchor=tall?"middle":"start",step=(h*.815-ty)/shown.length;
    const span=w*(tall?.88:.31),color=row===items[focus]?a:k;
    body+=enter("info"+i,text(x,ty+step*i,row.label,Math.min(34,step*.57),color,span,anchor,800)+
      text(x,ty+step*i+step*.43,row.note,Math.min(24,step*.35),k,span,anchor,450),s.cue(i,shown.length));
  });
  return finish(body);
}

function renderStudy(item,design,options) {
  if (sceneProgram(item.id)) return renderStyleScene(item,design,options);
  const stage=createStage(item,design,options);
  return stage && previewPlate(stage);
}
function sample(heading,kicker,rows,focus=1,action="reveal",unit="") {
  return {heading,kicker,items:rows.map(item=>typeof item==="string"?{label:item}:
    typeof item[1]==="number"?{label:item[0],value:item[1]}:{label:item[0],note:item[1],motif:item[2]}),focus,action,unit};
}
const routes=["长安","敦煌","喀什","撒马尔罕","巴格达","罗马"];
const levels=[["感知层","收集环境信息"],["决策层","选择行动"],["执行层","控制设备"]];
const dates=[["秦","公元前 221 年"],["西汉","公元前 202 年"],["新","公元 9 年"],["东汉","公元 25 年"]];
const db=[["检索系统","知识库"],["用户","提出问题"],["文档","分段建立索引"],["向量库","找相似段落"],["模型","组织答案"]];
const samples={
  nodes:sample("一次提问，如何找到答案？","智能检索  /  RAG",db,4),
  "cut-zoom":sample("放大一滴水","观察笔记",[["水分子","两个氢原子"],["分子间","氢键相连"]]),
  "compare-fold":sample("白天与黑夜","天文入门",[["向阳面","阳光直射"],["背阳面","进入夜晚"]],2),
  gears:sample("齿轮为何反向转动？","机械原理   /   传动",["主动轮","从动轮"]),
  ink:sample("用图形理解平方和","数学手记",[["直角边","a 和 b"],["斜边","c"],"a² + b² = c²"],3,"triangle"),
  ocean:sample("一条线段的中点","制图原理    01",[["作弧","半径相等"],["连线","经过交点"],["平分","左右等长"]],2,"compass"),
  chalk:sample("直角三角形的秘密","几何课    /    勾股定理",["a² + b² = c²","3² + 4² = 25","c = 5"],3,"triangle"),
  ruler:sample("如何作垂直平分线？","尺规作图    /    01",["以两端为圆心","等半径画弧","连结两个交点"],3,"compass"),
  cards:sample("你还记得吗？","英语词卡",[["Afterglow","落日余晖"]]),
  formula:sample("未知数藏在哪里？","代数  /  等式的性质",["3x + 6 = 21","3x = 21 − 6","x = 5"],3),
  lab:sample("气泡从哪里来？","科学实验",[["小苏打","加入白醋"],["二氧化碳","观察气泡"]],2),
  syllable:sample("拆开看懂一个单词","词根词缀  /  Unbreakable",[["un","不"],["break","打破"],["able","可……的"]],2),
  dynasty:sample("从秦到东汉","中 国 纪 年    ·    秦 汉 篇",dates,2),
  scroll:sample("千里江山","山水长卷",[["江流天地外","山色有无中"]]),
  archive:sample("消失的车票","疑 案 追 踪    ·    线 索 簿",[["乘客","没有下车记录","person"],["老车站","午夜停止检票","place"],["时钟","停在十一点","object"],["值班表","签名被涂改","document"]],2),
  relic:sample("一只彩陶罐","馆藏手记",[["几何纹","重复的菱形图案"]]),
  chronicle:sample("一封信的旅程","邮 政 往 事",[["驿站","骑手更换马匹"],["火车","沿铁路运送"],["航空","跨海传递"]],2),
  seal:sample("方寸之间","印章笔记",[["山川","刻去笔画，留下底色"]]),
  "night-map":sample("从上海飞向世界","城 市 航 线   /   连 接 示 意",["上海","伦敦","迪拜","悉尼","东京","新加坡"],1,"hub"),
  atlas:sample("丝绸之路","陆路交通    ·    主要节点示意",routes,4),
  metro:sample("在城市中换乘","出行手册  /  线路示意",["市集","中央站","天文馆","东湖","大学城"],2),
  sail:sample("穿过地中海","港口连线示意",["里斯本","巴塞罗那","那不勒斯","雅典"],3),
  contour:sample("翻越山口","模拟剖面    /    海拔",[["营地",360],["山腰",710],["垭口",920],["山谷",480]],3,"reveal","m"),
  travel:sample("沿着海岸出发","旅行手记    ·    地点示意",["伦敦","巴黎","罗马","雅典"],3),
  cursor:sample("如何给相册分类？","操作演示   /   相册",["导入照片",["新建相册","夏日旅行"],"分享相册"],2),
  console:sample("一次构建的过程","示例输出",[["prepare","ready"],["compile","done"],["bundle","dist/"],["preview","localhost"]],3),
  tunnel:sample("汽车如何感知路口？","智能驾驶",[["环境感知","识别车辆与道路边缘"]],1,"city"),
  orbit:sample("卫星为什么不会掉下来？","星球课堂   /   地球轨道",[["环绕地球","轨道示意"]]),
  signal:sample("如何分开两组样本？","分类示意",["决策边界"],1,"field"),
  block:sample("机器人如何行动？","拆开看懂   /   自动控制",levels,2),
  news:sample("通勤一周，时间花在哪？","数据观察    /    示例数据",[["地铁",135],["步行",65],["公交",90],["等车",42],["换乘",30]],1,"reveal"," 分钟"),
  editorial:sample("城市的第二种速度","慢 行 观 察",[["步行","抵达街角"],["骑行","连起社区"],["公共交通","穿过城区"]],2),
  slope:sample("一天的用电高峰","电力负荷   /   示例数据",[["凌晨",18],["清晨",33],["上午",49],["午后",38],["傍晚",62],["夜间",41]],5,"reveal","kW"),
  matrix:sample("一百人的上班路","出行调查  /  示例数据",[["步行",26],["地铁",44],["骑行",18],["开车",12]],2),
  dial:{...sample("充电进度","电池状态    /    示例数据",[["当前电量",76]],1,"reveal","%"),range:{min:0,max:100}},
  stream:sample("预算流向何处？","家庭开销  /  示例数据",[["住房",43],["饮食",29],["交通",17],["其他",11]],2,"reveal","%"),
  stick:sample("最后一步，怎么走？","小白的冒险  /  山谷篇",[["前方有缺口","先停下观察"]],1,"gap"),
  shadow:sample("等一班夜车","城市短篇",[["小林","车来了吗？"],["小川","再等一分钟。"]],2,"talk"),
  puppet:sample("木偶的第一天","小小剧场",[["阿木","我会动啦！"],["小杉","看我的手！"]],2,"point"),
  paper:sample("山外有山","剪纸故事",[["越过第一座山","更远的山峰才刚刚露出来"]]),
  comic:sample("轮到谁来当队长？","",[["阿沐","今天该我了！"],["小夏","要不，猜拳？"]],2,"react"),
  mono:sample("末班车","深夜放映",[["过客","我还赶得上吗？"]],1,"walk"),
  teardown:sample("一块屏幕有几层？","结构拆解   /   液晶屏",[["保护玻璃","隔离外部接触"],["液晶层","控制透光"],["背光模组","提供光源"]],2,"separate"),
  demo:sample("三步做完一张海报","产品演示",["选择画幅","添加标题",["导出图片","海报已保存"]],3),
  glass:sample("光的形状","材质研究",[["切面","折射与反射"],["边缘","高光掠过"]],2),
  tactile:sample("触觉的记忆","设计手记",[["织物","交错的纤维"],["按压","感受回弹"]]),
  studio:sample("镜头的内部","器材图鉴",[["保护镜","隔绝灰尘"],["光学镜组","汇聚光线"],["感光元件","记录光信号"]],2),
  peach:sample("好心情","表情实验室",[["微笑","从嘴角开始"]]),
  ribbon:sample("跟着线条走","", [["流动","把视线带向远处"]]),
  prism:sample("一束白光里的颜色","光学实验    /    色散示意",["红","橙","黄","绿","蓝","紫"]),
  stamp:sample("一枚奖章","荣誉时刻",[["完成挑战","坚持走到最后"]]),
  soundwave:sample("声音有形状吗？","听觉实验  /  频谱示意",["不同频率的强弱"]),
  kinetic:sample("用文字说话","",[["现在出发","每一步都算数"]]),
  print:sample("双色套印","版画工坊",[["第一色","铺上靛蓝"],["第二色","对齐朱红"]],2)
};

const sequel={
  comic:sample("石头，剪刀，布！","",[["阿沐","我出石头！"],["小夏","哈哈，我是布！"]],1,"talk"),
  dynasty:sample("新朝之后，汉室再兴","中 国 纪 年    ·    秦 汉 篇",dates,4),
  nodes:sample("找到资料，再组织回答","智能检索  /  RAG",db,5),
  block:sample("从判断到行动","拆开看懂   /   自动控制",levels,3,"assemble"),
  cursor:sample("最后分享给朋友","操作演示   /   相册",["导入照片","新建相册",["分享相册","生成分享链接"]],3),
  tunnel:sample("驶过路口时，继续观察","智能驾驶",[["跟踪车辆","路口通过后继续观察"]],1,"city"),
  chalk:sample("已知两边，求斜边","几何课    /    勾股定理",["6² + 8² = c²","36 + 64 = 100","c = 10"],3,"triangle")
};
export function studyDesign(id) {return Object.hasOwn(samples,id)?samples[id]:null;}
export const featuredStyles=["nodes","archive","night-map","comic","dynasty","block","news","tunnel","chalk","atlas","stick","signal"];
// Resolve the display order against the channel's own entries. A removed
// preset must not reappear in the background, even if it used to be featured.
export function orderedStudies(styles) {
  const available=new Map(styles.map(item=>[item.id,item]));
  const first=featuredStyles.map(id=>available.get(id)).filter(Boolean);
  return [...first,...styles.filter(item=>!featuredStyles.includes(item.id))];
}
export function studyFrames(item,expanded=false,ratio="16:9") {
  const design=studyDesign(item.id);
  if (!design) return [];
  const duration=expanded?5:3.8;
  const [width,height]=ratio.split(":").map(Number);
  const first=renderStudy(item,design,{duration,width,height});
  if (!first) return [];
  const scenes=[first];
  if (expanded && Object.hasOwn(sequel,item.id)) scenes.push(renderStudy(item,sequel[item.id],{duration,width,height,previous:first.sceneAnchor,index:2}));
  return scenes.map(scene=>({...scene,duration}));
}
