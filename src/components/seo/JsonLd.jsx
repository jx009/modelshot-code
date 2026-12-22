/** 结构化数据。转义 “<” 以免作品文案中的标签提前结束 script。 */
export default function JsonLd({ data }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
