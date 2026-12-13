import { test, expect } from "@playwright/test";

// Read-only, synthetic project. Exercise the actual session route and its CSS,
// including the previously cramped V3 speech statement, not a static mock page.
const sessionId = "studio-usage-layout";
const snapshot = {
  session: { id: sessionId, kind: "html", ratio: "16:9", name: "历史长卷", width: 1280, height: 720, duration: 40,
    messages: [{ id: "brief", role: "user", text: "讲讲中国历史" },
      { id: "reply", role: "assistant", text: "| 镜头 | 主题 | 时长 |\n| --- | --- | --- |\n| 2 | **唐** | 5 秒 |" }] },
  run: { id: "paused", version: 4, status: "paused", steps: 13, revision: 1, channel: "test",
    usage: { credits: 13, pauseAt: 0, pendingCost: 0, background: false, sources: [], pendingVisuals: [] } },
  versions: [], shared: [], fileId: null,
};
const catalog = { models: [{ id: "test", label: "动画模型 Animation director for a very long project name (SVG / HTML)",
  pricing: { inputTokensPer1M: 123456, cachedInputTokensPer1M: 2, outputTokensPer1M: 48 },
  webSearch: true, vision: true, frameVision: true, minBalance: 1, reviewFrames: 5 }], voices: [], backgroundReady: true };
const voiceCharges = [5832, 4464, 6648, 6048].map((audioMs, i) => ({
  stage: "voice", step: i+1, shots: [i+2], creditsCharged: 1,
  voice: { shot: i+2, audioMs, units: [24, 20, 25, 23][i], billingUnit: "characters", billingRate: 2 },
}));
const visual = { stage: "visual", shots: [1,2,3,4,5], inputTokens: 13500, cachedInputTokens: 123, outputTokens: 100, creditsCharged: 4 };
const statements = {
  3: { version: 3, versionCredits: 8, projectCredits: 37, reusedShots: [1], extras: [],
    charges: [...voiceCharges, visual, { ...visual, stage: "review", refundedAt: "2026-12-13T00:00:00Z" }] },
  4: { version: 4, versionCredits: 15, projectCredits: 37, reusedShots: [], extras: [{tool:"image",credits:2}],
    charges: Array.from({length:13}, (_, i) => ({ ...voiceCharges[0], shots:[i+1], step:i+1 })) },
};

for (const locale of ["zh", "en"]) test(`advanced inspector has one scrollport and legible charges (${locale})`, async ({ page, isMobile }, info) => {
  const zh=locale==="zh";
  const errors=[], requests=[];
  page.on("pageerror", error => errors.push(error.message));
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.route("**/api/animation/**", route => {
    const request=route.request();
    const {pathname,searchParams}=new URL(request.url());
    if (request.method() !== "GET") {errors.push(request.method()); return route.abort();}
    if (pathname.endsWith("/export")) return route.fulfill({json:{jobs:[]}});
    if (searchParams.has("catalog")) return route.fulfill({json:catalog});
    if (!searchParams.has("statement")) return route.fulfill({json:snapshot});
    const version=Number(searchParams.get("statement"));
    requests.push(version);
    if (version===2) return route.fulfill({status:503,json:{code:"REQUEST_FAILED"}});
    return route.fulfill({json:statements[version]});
  });
  await page.goto(`/${locale}/animation/${sessionId}`);
  const studio=page.locator(".an-work");
  const pane=studio.locator(".vs-inspector");
  const button=name => pane.getByRole("button",{name,exact:true});
  await expect(studio.locator(".vs-prose-rows dd strong")).toHaveText("唐");
  await studio.locator('[data-tool="settings"]').click();
  await pane.locator("summary").filter({hasText:zh?"能力与费率":"Features & rates"}).click();
  await expect(pane.locator(".vs-rate-grid dd")).toHaveText(["123456","2","48"]);
  await pane.getByRole("spinbutton").fill("50");
  expect(requests).toEqual([]);
  await button(zh?"用量明细":"Usage").click();
  const rows=pane.locator(".vs-charge-row");
  await expect(rows).toHaveCount(12);
  await pane.getByRole("button",{name:/显示更多|Show more/}).click();
  await expect(rows).toHaveCount(13);
  await button(zh?"上一版":"Prev").click();
  await expect(rows).toHaveCount(6);
  await expect(pane.locator(".vs-statement-total dd")).toHaveText(zh?["8 积分","37 积分"]:["8 credits","37 credits"]);
  await expect(rows.first()).toContainText(zh?"24 字 · 5.832 秒":"24 chars · 5.832 s");
  await expect(rows.last()).toContainText(zh?"已退款":"Refunded");
  await expect(pane.locator(".vs-related-costs")).toContainText(zh?"0 积分":"0 credits");
  await rows.first().click();
  await expect(pane.locator(".vs-charge-list details[open]")).toContainText(zh?"2 积分 / 100 字":"2 credits / 100 chars");
  for (const width of isMobile?[320,390,768]:[820,1024,1440]) {
    await page.setViewportSize({width,height:width<820?844:900});
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,zh?"dark":"light");
    await expect(pane).toBeVisible();
    const issues=await pane.evaluate(node=>{
      const failures=[];
      for(const el of node.querySelectorAll(".vs-scroll,.vs-statement,.vs-charge-row,.vs-step-info,.vs-step-cost,.vs-rate-grid")) {
        if (!el.clientWidth) continue;
        if (el.scrollWidth>el.clientWidth+1) failures.push(`overflow: ${el.className}`);
        if (!el.classList.contains("vs-scroll") && el.scrollHeight>el.clientHeight+1) failures.push(`clipped: ${el.className}`);
      }
      for (const el of node.querySelectorAll(".vs-charge-row")) {
        const a=el.querySelector(".vs-step-info").getBoundingClientRect();
        const b=el.querySelector(".vs-step-cost").getBoundingClientRect();
        if (a.right+4>b.left || el.clientHeight<44) failures.push(`crowded: ${el.innerText}`);
      }
      return failures;
    });
    expect(issues).toEqual([]);
    await info.attach(`usage-${locale}-${width}`,{body:await pane.screenshot(),contentType:"image/png"});
  }
  expect(requests).toEqual([4,3]);
  await rows.nth(4).click();
  await expect(pane.locator(".vs-charge-list details[open] .vs-facts").last()).toContainText("13,500 tokens");
  await button(zh?"上一版":"Prev").click();
  await expect(pane.getByRole("alert")).toBeVisible();
  await button(zh?"下一版":"Next").click();
  await expect(rows).toHaveCount(6);
  await button(zh?"项目设置":"Project").click();
  await expect(pane.getByRole("spinbutton")).toHaveValue("50");
  await page.keyboard.press("Escape");
  await expect(pane).toBeHidden();
  await studio.locator(".vs-usage").click();
  await expect(rows).toHaveCount(12);
  expect(errors).toEqual([]);
});
