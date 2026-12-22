import { ArrowRight } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import InspirationImage from "@/components/discover/InspirationImage";
import { coverAspect } from "@/lib/inspiration/presentation";
import styles from "./feature.module.css";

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
