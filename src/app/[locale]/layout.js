import localFont from "next/font/local";
import "../globals.css";
import "../select.css";
import StylesheetRecovery from "../../components/StylesheetRecovery";
import WebVitals from "../../components/WebVitals";
import { Providers } from "../providers";
import NavigationContent from "@/components/ui/NavigationContent";
import AnnouncementBanner from "../../components/AnnouncementBanner";
import { ThemeProvider } from "next-themes";
import { notFound } from "next/navigation";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/lib/seo/site";
import { initialAnnouncement } from "@/lib/server/announcements";
import enMessages from "../../../messages/en.json";
import zhMessages from "../../../messages/zh.json";

const MESSAGES = { en: enMessages, zh: zhMessages };
// 只在服务端使用的命名空间不下发到浏览器。
const SERVER_ONLY_NAMESPACES = new Set(["meta", "nav", "pricing"]);

/* 展示字体：时尚杂志衬线，标题专用（本地化，中文回落 Noto Serif SC / 系统宋体） */
const instrumentSerif = localFont({
  src: [
    { path: "../../fonts/instrument-serif-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/instrument-serif-400i.woff2", weight: "400", style: "italic" },
  ],
  variable: "--font-instrument-serif",
  display: "swap",
});

/* 正文字体：高可读无衬线（本地化） */
const geist = localFont({
  src: [
    { path: "../../fonts/geist-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/geist-500.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-geist",
  display: "swap",
});

// 首屏直出公告与作品链接，静态页面最多 5 分钟更新一次。
export const revalidate = 300;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const meta = MESSAGES[locale]?.meta || MESSAGES[routing.defaultLocale].meta;
  return {
    metadataBase: new URL(SITE_URL),
    title: meta.title,
    description: meta.description,
    // canonical 与 hreflang 由各页面给出（见 lib/seo/metadata.js），写在这里会被子页面继承成首页地址。
  };
}

export default async function LocaleLayout({ children, params }) {
  const { locale } = await params;
  // /api/* 不经过语言中间件，未匹配到接口的地址会落到这里，不能当成网页返回。
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [messages, announcement] = await Promise.all([getMessages(), initialAnnouncement()]);

  return (
    <html lang={locale} data-theme="dark" className={`${instrumentSerif.variable} ${geist.variable} h-full w-full`} suppressHydrationWarning>
      <body className={`min-h-dvh w-full flex flex-col antialiased bg-bg-page text-primary-text font-sans`}>
        {/* 全站只有深色主题：任何残留的浅色偏好、旧客户端或外部写入都在首屏改回深色，
            并持续兜底（包括 style.colorScheme），避免刷新后偶发变浅。 */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){var d=document.documentElement;function a(){if(d.getAttribute("data-theme")==="light")d.setAttribute("data-theme","dark");if(d.style.colorScheme==="light")d.style.colorScheme="dark";}a();try{if(localStorage.getItem("theme")!=="dark")localStorage.setItem("theme","dark");}catch(e){}if(window.MutationObserver)new MutationObserver(a).observe(d,{attributes:true,attributeFilter:["data-theme","style"]});})();` }} />
        <StylesheetRecovery locale={locale} />
        <WebVitals />
        {/* 全站强制深色：浅色主题与首屏作品墙的风格差距过大，脚本生成的浅色页面观感不稳，
            因此不再跟随系统或用户偏好。forcedTheme 会持续写回 data-theme="dark"，
            并忽略 localStorage 里残留的旧偏好。 */}
        <ThemeProvider attribute="data-theme" defaultTheme="dark" forcedTheme="dark" enableSystem={false} disableTransitionOnChange={false}>
          <NextIntlClientProvider messages={Object.fromEntries(Object.entries(messages).filter(([key]) => !SERVER_ONLY_NAMESPACES.has(key)))}>
            <Providers>
              <AnnouncementBanner initial={announcement} />
              {/* 首次绘制前量好公告高度，并隐藏本次会话已关闭的公告，避免页面加载后整体下移。 */}
              {announcement && <script dangerouslySetInnerHTML={{ __html: `(function(){var b=document.querySelector(".site-announcement"),d=document.documentElement;if(!b)return;try{if(b.dataset.closable&&sessionStorage.getItem("letai:announcement:"+b.dataset.id)===b.dataset.revision){d.setAttribute("data-announcement-dismissed","");return;}}catch(e){}d.style.setProperty("--site-announcement-height",b.getBoundingClientRect().height+"px");d.setAttribute("data-announcement","");})();` }} />}
              <div className="flex-1 flex flex-col min-h-0">
                <NavigationContent>{children}</NavigationContent>
              </div>
            </Providers>
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
