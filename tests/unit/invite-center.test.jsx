// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import InviteCenter from "../../src/components/InviteCenter.jsx";
import UserMenu from "../../src/components/UserMenu.js";
import AuthPanel from "../../src/components/auth/AuthPanel.jsx";
import { InviteManagement, InviteSettings } from "../../src/components/admin/InviteManagement.jsx";
import { captureInvite, clearInvite, storedInvite } from "../../src/lib/invite-attribution.js";

const mocks = vi.hoisted(() => ({api:vi.fn(),copy:vi.fn(),openInvite:vi.fn(),signin:vi.fn(),guest:false}));
vi.mock("@/lib/client-api",()=>({api:mocks.api,requestKey:()=>"same-invalid-response-retry-key"}));
vi.mock("next-auth/react",()=>({
  useSession:()=>mocks.guest ? {status:"unauthenticated",update:vi.fn()} : {data:{user:{id:"owner",role:"user"}},status:"authenticated"},
  signIn:mocks.signin,getProviders:async()=>({google:{}}),getSession:async()=>({user:{id:"new"}}),
}));
vi.mock("@/components/BrandLogo",()=>({BrandMark:()=>null}));
vi.mock("@/lib/auth-navigation",()=>({authDestination:path=>path}));
vi.mock("next-intl",()=>({useLocale:()=>"zh",useTranslations:()=>key=>key==="title" ? "邀请中心" : key}));
vi.mock("@/components/auth/AuthProvider",()=>({useAuth:()=>({open:vi.fn()})}));
vi.mock("@/components/billing/RechargeProvider",()=>({useRecharge:()=>({openInvite:mocks.openInvite})}));
vi.mock("@/components/ui/Modal",()=>({default:({children})=><div role="dialog">{children}</div>}));

const settings = {enabled:true,creditRateBps:1000,commissionRateBps:1000,validityDays:30,shareText:"加入 {{inviteUrl}}",description:"欢迎参加"};
let overview;
beforeEach(()=>{
  Object.defineProperty(navigator,"clipboard",{value:{writeText:mocks.copy},configurable:true});
  overview = {
    terms:{...settings,cash:false,rateBps:1000}, showCash:false,multi:false,inviteCode:"FROM01",
    codes:[{code:"FROM01",isActive:true,primary:true,count:2}],
    summary:{inviteeCount:2,paidInviteeCount:1,orderCount:3,granted:89,availableCredits:29,reversed:1,expired:0,settledCommission:5,pendingCommission:12,adjustment:0},
  };
  mocks.api.mockImplementation(async (url, options)=>{
    if(options.method) return {ok:true};
    const params=new URL(url,window.location.origin).searchParams;
    if(!params.has("tab")) return overview;
    const page=Number(params.get("page"));
    return {rows:params.get("tab")==="invitees" ? [{id:"i",emailMasked:"a***@example.test",orderCount:2,inviteCodeUsed:"FROM01"}] : [],
      total:20,page,pageSize:15};
  });
});
afterEach(()=>{
  cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); mocks.guest=false;
  clearInvite(); window.history.replaceState(null,"","/");
});

it("captures ref and aff immediately while preserving hash, unrelated parameters and history state",()=>{
  window.history.replaceState({from:"entry"},"","/zh?auth=login&ref=from01&keep=1#spot");
  captureInvite();
  expect(storedInvite()).toBe("FROM01");
  expect(window.location.search).toBe("?auth=login&keep=1");
  expect(window.location.hash).toBe("#spot");
  expect(window.history.state).toEqual({from:"entry"});
  clearInvite();
  vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("disabled");});
  window.history.replaceState(null,"","/zh?aff=nice");
  captureInvite();captureInvite();
  expect(window.location.search).toBe("");
  expect(storedInvite()).toBe("NICE");
  clearInvite();expect(storedInvite()).toBe("");
});
it("opens the same menu entry for a regular user",()=>{
  render(<UserMenu user={{role:"user",email:"user@example.test"}}/>);
  fireEvent.click(screen.getByRole("button",{name:"user@example.test"}));
  fireEvent.click(screen.getByRole("menuitem",{name:"邀请中心"}));
  expect(mocks.openInvite).toHaveBeenCalled();
});
it("sends the captured code on email challenge, registration and Google start without keeping it in the URL",async()=>{
  mocks.guest=true;
  mocks.signin.mockResolvedValue({ok:true});
  const done=vi.fn();
  const send=vi.fn(async()=>({ok:true,json:async()=>({ok:true})}));
  vi.stubGlobal("fetch",send);
  window.history.replaceState(null,"","/zh?ref=FROM01");
  captureInvite();
  render(<AuthPanel request={{}} onClose={vi.fn()} onSuccess={done}/>);
  fireEvent.click(await screen.findByText("googleBtn"));
  expect(mocks.signin).toHaveBeenCalledWith("google",{refCode:"FROM01",callbackUrl:window.location.origin+"/zh"});
  fireEvent.click(screen.getByText("免费注册"));
  fireEvent.change(screen.getByLabelText("emailLabel"),{target:{value:"person@example.test"}});
  fireEvent.click(screen.getByText("sendCode"));
  await screen.findByText("codeSent");
  expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({purpose:"REGISTER",refCode:"FROM01"});
  fireEvent.change(screen.getByLabelText("codeLabel"),{target:{value:"123456"}});
  fireEvent.change(screen.getByLabelText("passwordLabel"),{target:{value:"test-password"}});
  fireEvent.change(screen.getByLabelText("确认密码"),{target:{value:"test-password"}});
  fireEvent.click(screen.getByText("registerSubmit"));
  await waitFor(()=>expect(done).toHaveBeenCalledTimes(1));
  expect(JSON.parse(send.mock.calls[1][1].body).refCode).toBe("FROM01");
  expect(storedInvite()).toBe("");
});
it("shows ordinary rewards, separate copy actions and a working paginated search",async()=>{
  render(<InviteCenter onClose={vi.fn()}/>);
  await screen.findByText("a***@example.test");
  expect(screen.getByText("10%")).toBeTruthy();
  expect(screen.getByText("累计奖励积分")).toBeTruthy();
  expect(screen.getByText("可用奖励积分")).toBeTruthy();
  expect(screen.getByText("29")).toBeTruthy();
  expect(screen.queryByText("佣金明细")).toBeNull();
  const link=window.location.origin+"/zh/login?ref=FROM01";
  fireEvent.click(screen.getByText("复制链接"));
  await screen.findByText("已复制");
  expect(mocks.copy).toHaveBeenLastCalledWith(link);
  fireEvent.click(screen.getByText("复制分享文案和链接"));
  await screen.findByText("分享文案已复制");
  expect(mocks.copy).toHaveBeenLastCalledWith("加入 "+link);
  fireEvent.click(screen.getByLabelText("下一页"));
  await screen.findByText("2 / 2");
  fireEvent.change(screen.getByLabelText("搜索邀请明细"),{target:{value:"FROM01"}});
  fireEvent.click(screen.getByText("查询"));
  await screen.findByText("1 / 2");
  expect(mocks.api.mock.calls.at(-1)[0]).toContain("q=FROM01");
  fireEvent.click(screen.getByText("修改主码"));
  fireEvent.change(screen.getByLabelText("修改主邀请码"),{target:{value:"abc"}});
  fireEvent.click(screen.getByText("保存"));
  await screen.findByText(/请填写/);
  expect(screen.queryByText("新增邀请码")).toBeNull();
});
it("shows the actual rate and expiry and keeps empty invite history free of search controls",async()=>{
  overview.summary.inviteeCount=0;
  overview.terms.rateBps=1250;
  overview.terms.validityDays=0;
  mocks.api.mockImplementation(async url=>url.includes("tab=") ? {rows:[],total:0,pageSize:15,page:1} : overview);
  render(<InviteCenter onClose={vi.fn()}/>);
  await screen.findByText("暂无邀请记录");
  expect(screen.queryByLabelText("搜索邀请明细")).toBeNull();
  expect(screen.getByText("12.5%")).toBeTruthy();
  expect(screen.getByText(/永久有效/)).toBeTruthy();
  expect(screen.getByText("欢迎参加")).toBeTruthy();
  const rules=screen.getByRole("button",{name:"奖励规则"});
  const details=document.getElementById(rules.getAttribute("aria-controls"));
  expect(details.hidden).toBe(true);
  fireEvent.click(rules);
  expect(details.hidden).toBe(false);
  expect(details.textContent).toContain("向下取整");
  expect(details.textContent).toContain("退款");
  fireEvent.click(rules);
  expect(details.hidden).toBe(true);
  fireEvent.click(screen.getByRole("button",{name:"积分奖励"}));
  await screen.findByText("暂无记录");
});
it("switches channel links, disables a code and presents agent payouts in the selected currency",async()=>{
  overview.multi=true; overview.terms.cash=true; overview.showCash=true;
  const code="LONG123INVITECODE987";
  overview.codes.push({code,isActive:true,managed:true,count:7});
  render(<InviteCenter onClose={vi.fn()}/>);
  fireEvent.click(await screen.findByText("渠道邀请码"));
  expect(screen.getByText("7 人注册").closest("details").open).toBe(true);
  fireEvent.change(screen.getByLabelText("选择邀请码"),{target:{value:code}});
  expect(screen.getByLabelText("邀请链接").value).toContain("?ref="+code);
  fireEvent.click(screen.getByText("复制链接"));
  await screen.findByText("已复制");
  expect(mocks.copy).toHaveBeenCalledWith(window.location.origin+"/zh/login?ref="+code);
  fireEvent.click(screen.getByText("停用"));
  await screen.findByText("邀请码已更新。");
  expect(mocks.api).toHaveBeenCalledWith("/api/invite",{method:"POST",body:{action:"toggle",code,active:false}});
  fireEvent.click(await screen.findByText("佣金明细"));
  await screen.findByText("暂无记录");
  fireEvent.change(screen.getByLabelText("结算币种"),{target:{value:"usd"}});
  await screen.findByText("暂无记录");
  expect(mocks.api.mock.calls.at(-1)[0]).toContain("currency=usd");
  expect(mocks.api.mock.calls.at(-1)[0]).toContain("tab=commissions");
});
it("keeps history accessible when new invitations are disabled",async()=>{
  overview.terms.enabled=false;
  render(<InviteCenter onClose={vi.fn()}/>);
  await screen.findByText("a***@example.test");
  expect(screen.queryByText("复制链接")).toBeNull();
  expect(screen.getByText(/邀请活动已暂停/)).toBeTruthy();
});
it("sends numeric overrides, explicit backfill choices and minor currency amounts from the admin form",async()=>{
  const account={id:"agent",name:"合作伙伴",role:"agent",status:"active",agentCommissionRate:null,pendingCommission:12,settledCommission:0};
  render(<InviteManagement account={account} settings={settings} currency="cny" onClose={vi.fn()} onSaved={vi.fn()}/>);
  await screen.findByText("邀请码与注册人数");
  fireEvent.change(screen.getByLabelText("个人佣金（%）"),{target:{value:"12.5"}});
  fireEvent.click(screen.getByText("保存设置"));
  await screen.findByText("已保存邀请人配置。");
  const actions=()=>mocks.api.mock.calls.filter(([,args])=>args.method).map(([,args])=>args.body);
  expect(actions()[0]).toMatchObject({action:"account",agentCommissionRate:0.125});
  fireEvent.change(screen.getByLabelText("个人佣金（%）"),{target:{value:""}});
  fireEvent.click(screen.getByText("保存设置"));
  await waitFor(()=>expect(actions()[1].agentCommissionRate).toBeNull());
  expect(screen.getByLabelText("同时补发历史订单奖励").checked).toBe(false);
  fireEvent.change(screen.getByLabelText("本次结算金额"),{target:{value:"5.12"}});
  fireEvent.change(screen.getByLabelText("结算备注"),{target:{value:"合作款入账"}});
  fireEvent.click(screen.getByText("确认登记结算"));
  await waitFor(()=>expect(actions()[2]).toMatchObject({currency:"cny",amountMinor:512}));
});
it("restricts global controls and persists percentage settings as integer basis points",async()=>{
  const props={settings,onSaved:vi.fn()};
  const {rerender}=render(<InviteSettings {...props} canConfigure={false}/>);
  expect(screen.queryByText("保存邀请设置")).toBeNull();
  rerender(<InviteSettings {...props} canConfigure/>);
  fireEvent.change(screen.getByLabelText("普通用户返积分（%）"),{target:{value:"12.34"}});
  fireEvent.click(screen.getByText("保存邀请设置"));
  await screen.findByText(/邀请设置已保存/);
  expect(mocks.api.mock.calls[0][1].body.settings.creditRateBps).toBe(1234);
});
