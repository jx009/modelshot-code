// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import Settings from "../../src/app/[locale]/admin/settings/page.js";
import Orders from "../../src/app/[locale]/admin/orders/page.js";
import Presets from "../../src/app/[locale]/admin/presets/page.js";
import Cost from "../../src/app/[locale]/admin/cost/page.js";
import Operations from "../../src/app/[locale]/admin/operations/page.js";

const mocks = vi.hoisted(() => ({ resource: vi.fn(), api: vi.fn() }));
vi.mock("@/hooks/useRemoteResource", () => ({ useRemoteResource: mocks.resource }));
vi.mock("@/hooks/useAdminReason", () => ({ useAdminReason: () => ({ dialog: null }) }));
vi.mock("@/components/admin/CreationAccessSettings", () => ({ default: () => <div>开放权限</div> }));
vi.mock("@/lib/client-api", () => ({ api: mocks.api, requestKey: () => "test-id" }));
vi.mock("next-intl", () => ({ useLocale: () => "zh" }));
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

function click(name) { fireEvent.click(screen.getByRole("button", { name })); }

test("keeps typed system settings when switching categories without saving", async () => {
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ configs: [] }) }));
  vi.stubGlobal("fetch", fetch);
  render(<Settings />);
  click("邮件 SMTP");
  const host = await screen.findByLabelText("SMTP Host");
  fireEvent.change(host, { target: { value: "mail.example.test" } });
  click("新用户注册");
  expect(host.closest("[hidden]")).toBeTruthy();
  click("邮件 SMTP");
  expect(screen.getByLabelText("SMTP Host").value).toBe("mail.example.test");
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("order filters reset pagination and display the currency of the individual order", () => {
  mocks.resource.mockReturnValue({ data: {
    orders: [{ id: "order-id", amount: 45.6, currency: "cny", type: "credits", status: "paid", User: { email: "shop@example.test" } }],
    total: 40, pageSize: 20,
  }, reload: vi.fn() });
  render(<Orders />);
  const table = within(screen.getByRole("table"));
  expect(table.getByText("shop@example.test")).toBeTruthy();
  expect(table.getByText(/¥45.60/)).toBeTruthy();
  click("下一页");
  expect(mocks.resource).toHaveBeenLastCalledWith("/api/admin/orders?page=2&status=&type=");
  click("已支付");
  expect(mocks.resource).toHaveBeenLastCalledWith("/api/admin/orders?page=1&status=paid&type=");
  fireEvent.change(screen.getByLabelText("订单类型"), { target: { value: "credits" } });
  expect(mocks.resource).toHaveBeenLastCalledWith("/api/admin/orders?page=1&status=paid&type=credits");
  click("重置");
  expect(mocks.resource).toHaveBeenLastCalledWith("/api/admin/orders?page=1&status=&type=");
});

test("opens the scene entry on scenes, with the model preset tab still available", () => {
  mocks.resource.mockReturnValue({ data: [] });
  render(<Presets />);
  expect(mocks.resource).toHaveBeenCalledWith("/api/admin/presets?type=scenes");
  click("模特预设");
  expect(mocks.resource).toHaveBeenLastCalledWith("/api/admin/presets?type=models");
});

test("switching operation views does not replay, refund or change a subscription", () => {
  mocks.resource.mockReturnValue({ data: {
    metrics: { queued: 3 }, alerts: [], events: [], orders: [{id:"order", currency:"usd", amountMinor:300, status:"paid"}],
    refunds: [], subscriptionChanges: [], audit: [{id:"log", action:"更新配置", createdAt: 0, detail:"已审核"}],
  }, reload: vi.fn() });
  render(<Operations />);
  expect(screen.getByText("排队中")).toBeTruthy();
  click("退款与审核");
  expect(screen.getByRole("button", {name:"退款"})).toBeTruthy();
  click("订阅变更");
  click("管理审计");
  expect(screen.getByText("更新配置")).toBeTruthy();
  expect(mocks.api).not.toHaveBeenCalled();
});

test("cost trend uses a fixed half-height for both directions and shows the selected values", () => {
  mocks.resource.mockReturnValue({data:{
    month:{ revenue:12, cost:3, paidOrders:1, generatedImages:12, margin:75 },
    trend:[{date:"12/21", revenue:12, cost:3, margin:75}], providers:[],
  }, reload:vi.fn()});
  render(<Cost />);
  const day = screen.getByRole("img", {name:/12\/21 收入/});
  expect(day.children[0].classList.contains("h-1/2")).toBe(true);
  expect(day.children[1].firstElementChild.style.height).toBe("24%");
  fireEvent.click(day);
  expect(screen.getByText(/12\/21 · 收入 \$12 · 成本 \$3/)).toBeTruthy();
});
