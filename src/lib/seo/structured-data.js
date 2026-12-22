import { SITE_NAME, SITE_NAME_EN, SITE_URL, absoluteUrl, localeUrl } from "./site.js";

const ORGANIZATION = `${SITE_URL}/#organization`;

export function siteGraph(locale) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": ORGANIZATION, name: SITE_NAME, alternateName: SITE_NAME_EN, url: SITE_URL, logo: absoluteUrl("/icon.svg") },
      { "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: SITE_NAME, alternateName: SITE_NAME_EN, url: SITE_URL, inLanguage: locale === "en" ? "en" : "zh-CN", publisher: { "@id": ORGANIZATION } },
    ],
  };
}

export function breadcrumbs(locale, trail) {
  const rows = [[locale === "en" ? "Home" : "首页", ""], ...trail];
  return {
    "@type": "BreadcrumbList",
    itemListElement: rows.map(([name, path], index) => ({ "@type": "ListItem", position: index + 1, name, item: localeUrl(locale, path) })),
  };
}

export function workGraph({ locale, path, name, description, image, thumbnail, size }) {
  const [width, height] = (size || "").split("x").map(Number);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ImageObject", name, description, url: localeUrl(locale, path), contentUrl: absoluteUrl(image),
        ...(thumbnail ? { thumbnailUrl: absoluteUrl(thumbnail) } : {}),
        ...(width > 0 && height > 0 ? { width, height } : {}),
        publisher: { "@id": ORGANIZATION },
      },
      breadcrumbs(locale, [[name, path]]),
    ],
  };
}

export function featureGraph({ locale, path, name, description, faq }) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebApplication", name: `${locale === "en" ? SITE_NAME_EN : SITE_NAME} · ${name}`, description, url: localeUrl(locale, path), applicationCategory: "DesignApplication", operatingSystem: "Web", provider: { "@id": ORGANIZATION } },
      breadcrumbs(locale, [[name, path]]),
      { "@type": "FAQPage", mainEntity: faq.map(([question, answer]) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } })) },
    ],
  };
}
