export const engines = ["Google","百度","Bing","搜狗","360","DuckDuckGo","Yahoo"];
export function engineOf(referrer) {
  if (!referrer) return null;
  let host;
  try {host=new URL(referrer).hostname.toLowerCase();} catch {return null;}
  if (/^(www\.|m\.)?google\.(com|[a-z]{2}|com\.[a-z]{2}|co\.[a-z]{2})$/.test(host)) return "Google";
  if (/^(www\.|m\.|wap\.)?baidu\.com$/.test(host)) return "百度";
  if (/^(www\.|cn\.)?bing\.com$/.test(host)) return "Bing";
  if (/^(www\.|m\.)?sogou\.com$/.test(host)) return "搜狗";
  if (/^(www\.|m\.)?so\.com$/.test(host)) return "360";
  if (/^(www\.)?duckduckgo\.com$/.test(host)) return "DuckDuckGo";
  if (host==="search.yahoo.com") return "Yahoo";
  return null;
}

// Only accept a public route. Never forward a query, fragment or project ID.
export const landingPattern=/^\/(en|zh)(?:\/(?:commerce|creation|studio-v2|video|(?:tools|guides|watch|templates|features|explore)(?:\/[a-zA-Z0-9_-]{1,80})?))?$/;
export function searchArrival(referrer,pathname,query) {
  const source=engineOf(referrer);
  if (!source || !landingPattern.test(pathname)) return null;
  const params=new URLSearchParams(query);
  if (["gclid","msclkid","bd_vid","document","project","session"].some(key=>params.has(key)) ||
    /^(?:ppc|cpc|paid|display|paidsearch)$/i.test(params.get("utm_medium")||"")) return null;
  return {source,landing:pathname};
}
