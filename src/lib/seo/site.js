import { routing } from "../../i18n/routing.js";

// 搜索引擎看到的主域名，构建时可用 NEXT_PUBLIC_SITE_URL 覆盖。
// 不读取 NEXTAUTH_URL：那是登录回调地址，可能带 www，构建阶段也没有值。
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://letaidraw.cn").replace(/\/+$/, "");
export const SITE_NAME = "来塔绘梦";
export const SITE_NAME_EN = "Letai Draw";
// 留空时页脚不显示备案信息。
export const ICP_NUMBER = process.env.NEXT_PUBLIC_ICP_NUMBER || "";

export const absoluteUrl = value => new URL(value, `${SITE_URL}/`).href;
export const localeUrl = (locale, path = "") => `${SITE_URL}/${locale}${path}`;
export const languageUrls = (path = "") => ({
  ...Object.fromEntries(routing.locales.map(locale => [locale, localeUrl(locale, path)])),
  "x-default": localeUrl(routing.defaultLocale, path),
});
