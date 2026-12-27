import { ArrowRight } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import InspirationImage from "@/components/discover/InspirationImage";
import { coverAspect } from "@/lib/inspiration/presentation";
import styles from "./feature.module.css";

function LessonExample({zh}) {
  const pages=zh ? [
    ["对称轴在哪里？","将一张长方形纸对折。哪两条边会重合？"],
    ["沿折痕展开","把左右两边对齐，再沿着中间的折痕画一条虚线。"],
    ["换成正方形试试","沿对角线折叠，看看两个三角形能否完全重合。"],
  ] : [
    ["Find the line of symmetry","Fold a rectangle. Which edges meet?"],
    ["Unfold the paper","Match the two sides and trace the crease down the centre."],
    ["Try a square","Fold along a diagonal. Do the two triangles overlap exactly?"],
  ];
  return <section className={styles.example}>
    <h2>{zh?"课堂课件示例 · 认识对称轴":"Sample lesson · Lines of symmetry"}</h2>
    <div>{pages.map(([title,body],i)=><article key={title}>
      <small>0{i+1} / 03</small>
      <svg viewBox="0 0 240 100" aria-hidden="true">
        <rect x={i===2?80:46} y="10" width={i===2?80:148} height="80" stroke="currentColor" fill="none" strokeWidth="1.5"/>
        <path fill="currentColor" opacity=".16" d={i===2?"M80 10H160L80 90Z":i===1?"M46 10H120V90H46Z":"M46 10H194V90H46Z"}/>
        {i!==0 && <path d={i===2?"M70 100L170 0":"M120 0V100"} stroke="currentColor" strokeWidth="2" strokeDasharray="5 4"/>}
      </svg>
      <h3>{title}</h3><p>{body}</p>
    </article>)}</div>
    <Link className={styles.action} href="/guides/lesson-slides">{zh?"查看课件制作教程":"Read the lesson guide"}<ArrowRight size={16}/></Link>
  </section>;
}

/** 功能介绍页：服务端直出全部正文，浏览器只负责链接和图片。 */
export default function FeaturePage({ feature, works, others, zh }) {
  const text = (cn, en) => zh ? cn : en;
  const name = item => zh ? item.title : item.titleEn || item.title;
  const [lead, ...rest] = works;
  return <main className={styles.page}>
    <header className={styles.hero}>
      <h1>{feature.heading}</h1>
      <div><p>{feature.intro}</p><Link href={feature.tool} className={styles.action}>{feature.action}<ArrowRight size={18} /></Link></div>
    </header>
    {feature.slug==="ai-ppt" && <LessonExample zh={zh}/>}
    {rest.length > 1 && <ul className={styles.wall} aria-label={text("可以参考的作品", "Works to start from")}>{[lead, ...rest].slice(0, 6).map((item, i) => <li key={item.id} style={{ "--ratio": coverAspect(item) }}><Link href={`/explore/${item.id}`}>
      <span><InspirationImage item={item} thumbnail alt={name(item)} fill sizes="(max-width: 900px) 60vw, 420px" style={{ objectFit: "cover" }} loading={i < 3 ? "eager" : "lazy"} /></span>{name(item)}
    </Link></li>)}</ul>}
    <section className={styles.section}>
      <h2>{text("适合用来做什么", "What it is good for")}</h2>
      <dl className={styles.uses}>{feature.uses.map(([title, body]) => <div key={title}><dt>{title}</dt><dd>{body}</dd></div>)}</dl>
    </section>
    <section className={styles.section}>
      <h2>{text("使用步骤", "How it works")}</h2>
      <ol className={styles.steps}>{feature.steps.map(step => <li key={step}>{step}</li>)}</ol>
    </section>
    <section className={styles.section}>
      <h2>{text("常见问题", "Questions")}</h2>
      <dl className={styles.faq}>{feature.faq.map(([question, answer]) => <div key={question}><dt>{question}</dt><dd>{answer}</dd></div>)}</dl>
    </section>
    <nav className={styles.others} aria-label={text("其他功能", "Other features")}>{others.map(item => <Link key={item.href} href={item.href}><b>{item.title}</b><span>{item.summary}</span></Link>)}</nav>
  </main>;
}
