import { expect, it, vi } from "vitest";
import { recordPaidCommission, reverseCommission, maintainInviteRewards, outstandingCreditRefund } from "../../src/lib/domain/billing/commissions.js";
import { defaultInviteSettings, inviteSettingsSchema } from "../../src/lib/domain/identity/invite-settings.js";
import { manageInvitation } from "../../src/lib/domain/identity/invite-admin.js";
import { settleCommission } from "../../src/lib/invite-service.js";
import { cashBalance, creditTotals, invitePage, inviteOverview } from "../../src/lib/invite-report.js";
import { reserveCreditLots } from "../../src/lib/domain/billing/ledger.js";
import { epaySign, fulfillEpay } from "../../src/lib/domain/billing/epay.js";
import { processPaymentEvent } from "../../src/lib/domain/billing/payments.js";

vi.mock("../../src/lib/prisma.js", () => ({ prisma:{} }));
vi.mock("../../src/lib/domain/billing/recharge-config.js", () => ({ getPaymentConfig:vi.fn(), validateGateway:vi.fn() }));

const order = { id:"o1", userId:"buyer", type:"credits", currency:"cny", status:"paid", amountMinor:1000, metadata:JSON.stringify({credits:117}) };
const key = "idempotent-test-key";
function assign(row, data) {
  for (const [k,v] of Object.entries(data)) {
    if (v?.increment !== undefined) row[k] += v.increment;
    else if (v?.decrement !== undefined) row[k] -= v.decrement;
    else row[k] = v;
  }
  return row;
}
function model(defaults = {}) {
  const rows = [];
  const matches = where => row => Object.entries(where).every(([k,v]) => row[k] === v);
  return {
    rows,
    findUnique: ({where}) => rows.find(matches(where)),
    findMany: ({where}) => rows.filter(matches(where)),
    create: ({data}) => {
      const next = {...defaults,id:"id" + rows.length, ...data};
      rows.push(next);
      return next;
    },
    update: ({where,data}) => assign(rows.find(matches(where)), data),
    updateMany: ({where,data}) => ({count:rows.filter(matches(where)).map(row => assign(row,data)).length}),
    aggregate: ({where}) => ({_sum:{amountMinor:rows.filter(matches(where)).reduce((s,r)=>s+r.amountMinor,0)}}),
  };
}
function fixture(role = "user") {
  const db = {
    config:{ ...defaultInviteSettings },
    $transaction:fn=>fn(db),
    $queryRaw:([sql]) => sql.includes("CreditLot") ? db.inviteCreditReward.rows : sql.includes("WITH RECURSIVE") ? (db.cycle ? [{}] : []) : sql.includes("SELECT o.*") ? db.orders : [],
    $executeRaw:(_, date, ids) => {
      for (const row of db.inviteCommission.rows) if (ids.values.includes(row.id)) {
        Object.assign(row, {settledMinor:row.amountMinor-row.reversedMinor,status:"settled",settledAt:date});
      }
    },
    user:model({status:"active",credits:0}),
    systemConfig:{ findUnique:()=>({ value:JSON.stringify(db.config) }) },
    inviteCreditReward:model({reversed:0,expired:0,refundTarget:0}),
    creditTransaction:model(), creditLot:model({reserved:0,frozen:false}),
    inviteCommission:model({status:"pending",reversedMinor:0,settledMinor:0}),
    commissionAdjustment:model({settledAt:null}), agentCommissionSettlementLog:model(),
    adminAuditLog:model(), pendingGoogleInvite:{deleteMany:vi.fn()},
  };
  db.owner = db.user.create({data:{id:"owner",role,inviteCode:"HELLO"}});
  db.buyer = db.user.create({data:{id:"buyer",role:"user",email:"new@example.test",inviterId:"owner"}});
  db.user.create({data:{id:"admin",role:"admin"}});
  return db;
}
const pay = (db,amount,token=key,currency="cny") => settleCommission("owner","admin","到账确认",token,db,currency,amount);

it("routes repeated Epay notifications through one paid purchase and one invitation reward",async()=>{
  const db=fixture(), cfg={merchantId:"tester",merchantKey:"local-fixture"};
  db.order=model();
  const snapshot={provider:"epay",merchantId:cfg.merchantId,method:"alipay",credits:117};
  db.order.create({data:{...order,status:"pending",metadata:JSON.stringify(snapshot)}});
  const params={pid:cfg.merchantId,type:snapshot.method,trade_status:"TRADE_SUCCESS",out_trade_no:order.id,trade_no:"sample",money:"10.00"};
  params.sign=epaySign(params,cfg.merchantKey);
  await fulfillEpay(params,{db,cfg});
  await fulfillEpay(params,{db,cfg});
  expect(db.buyer.credits).toBe(117);
  expect(db.owner.credits).toBe(11);
  expect(db.creditTransaction.rows.map(r=>r.type)).toEqual(["purchase","invite_reward"]);
});
it("routes Stripe checkout and refund notifications through the same reward and clawback ledger",async()=>{
  const db=fixture();
  db.order=model(); db.paymentEvent=model({attempts:0}); db.refundRequest=model();
  const purchase=db.order.create({data:{...order,planId:"basic",currency:"usd",status:"pending",refundedMinor:0,reclaimedCredits:0}});
  db.order.findFirst=()=>purchase;
  const checkout={id:"session",metadata:{userId:order.userId,planId:"basic"},payment_status:"paid",payment_intent:"payment",currency:"usd",amount_total:1000};
  const refund={payment_intent:"payment",currency:"usd",amount_refunded:1000};
  for(const [id,type,object] of [["1","checkout.session.completed",checkout],["2","checkout.session.completed",checkout],
    ["3","charge.refunded",refund],["4","charge.refunded",refund]]){
    db.paymentEvent.create({data:{id,payload:{type,created:123,data:{object}}}});
    await processPaymentEvent(id,{db});
  }
  expect(db.owner.credits).toBe(0);
  expect(db.buyer.credits).toBe(0);
  expect(db.creditTransaction.rows.map(r=>r.amount)).toEqual([117,11,-117,-11]);
});

it.each(["user","admin","root"])("grants floored base credits per recharge for %s, independent of currency or later role changes",async role=>{
  const db = fixture(role);
  await recordPaidCommission(db, order);
  await recordPaidCommission(db, {...order,id:"o2",currency:"usd",metadata:'{"credits":200,"baseCredits":75}'});
  await recordPaidCommission(db, {...order,id:"o3",type:"subscription"});
  db.owner.role = "agent";
  await recordPaidCommission(db, order);
  expect(db.owner.credits).toBe(18);
  expect(db.creditTransaction.rows.map(row=>row.amount)).toEqual([11,7]);
  expect(db.inviteCommission.rows).toHaveLength(0);
  expect(db.inviteCreditReward.rows[0].expiresAt.getTime()-Date.now()).toBeGreaterThan(29*86400000);
});
it("honors the global switch, 0 rates, independent rates, permanent rewards and invalid owners",async()=>{
  for (const edit of [db=>db.config.enabled=false,db=>db.config.creditRateBps=0,db=>db.owner.status="banned",db=>db.buyer.inviterId="buyer"]) {
    const db = fixture(); edit(db);
    await recordPaidCommission(db,order);
    expect(db.creditTransaction.rows).toHaveLength(0);
  }
  const db = fixture(); db.config.creditRateBps=2500; db.config.validityDays=0;
  await recordPaidCommission(db,order);
  expect(db.inviteCreditReward.rows[0]).toMatchObject({granted:29,expiresAt:null});
  expect(inviteSettingsSchema.safeParse({...db.config,shareText:"no link"}).success).toBe(false);
  expect(inviteSettingsSchema.safeParse({...db.config,shareText:"来吧 {{inviteUrl}}"}).success).toBe(true);
});
it("does not reward pending, failed, disputed or fully refunded orders",async()=>{
  const db=fixture();
  for (const status of ["pending","failed","disputed","refunded"]) await recordPaidCommission(db,{...order,status});
  await recordPaidCommission(db,{...order,refundedMinor:order.amountMinor});
  expect(db.creditTransaction.rows).toHaveLength(0);
});
it("distinguishes available credits from lifetime grants and keeps currencies separate",async()=>{
  const db=fixture("agent");
  db.owner.inviteCode="FROM01";
  db.user.groupBy=()=>[{inviteCodeUsed:"FROM01",_count:{_all:2}},{inviteCodeUsed:null,_count:{_all:1}}];
  db.user.count=()=>2;
  db.order={groupBy:()=>[{currency:"cny",_count:{_all:3},_sum:{amountMinor:700,refundedMinor:100}},{currency:"usd",_count:{_all:1},_sum:{amountMinor:300,refundedMinor:0}}]};
  db.$queryRaw=()=>[{credits:18}];
  db.inviteCodeAlias={findMany:()=>[]};
  db.inviteCreditReward.aggregate=()=>({_sum:{granted:50,reversed:7,expired:4}});
  db.inviteCommission.groupBy=()=>[{currency:"cny",_sum:{amountMinor:100,reversedMinor:20,settledMinor:10}}];
  db.commissionAdjustment.groupBy=()=>[{currency:"cny",_sum:{amountMinor:-10}}];
  db.agentCommissionSettlementLog.groupBy=()=>[{currency:"usd",_sum:{amountMinor:90}}];
  const result = await inviteOverview(db,"owner","cny");
  expect(result.codes[0].count).toBe(2);
  expect(result.summary).toMatchObject({inviteeCount:3,paidInviteeCount:2,orderCount:4,granted:50,availableCredits:18,totalOrderAmount:6,pendingCommission:0.6,settledCommission:0});
  expect(result.balances.usd).toMatchObject({totalOrderAmount:3,pendingCommission:0,settledCommission:0.9});
});
it("reverses cumulative refunds once, respects reservations and recovers only the released amount",async()=>{
  const db=fixture();
  await recordPaidCommission(db,order);
  for (const amount of [250,250,100]) await reverseCommission(db,order,amount);
  expect(db.owner.credits).toBe(8);
  const lot = db.creditLot.rows[0], row=db.inviteCreditReward.rows[0];
  lot.reserved=3; lot.remaining-=2; db.owner.credits-=2;
  await reverseCommission(db,order,1000);
  expect(lot).toMatchObject({frozen:true,remaining:3,reserved:3});
  expect(db.owner.credits).toBe(3);
  lot.reserved=0;
  await maintainInviteRewards(db);
  expect(db.owner.credits).toBe(0);
  expect(outstandingCreditRefund(row)).toBe(2);
  expect(db.creditTransaction.rows.map(t=>t.amount)).toEqual([11,-3,-3,-3]);
});
it("expires only unused rewards and never debits the same amount again on refund",async()=>{
  const db=fixture();
  await recordPaidCommission(db,order);
  const lot=db.creditLot.rows[0], row=db.inviteCreditReward.rows[0];
  lot.expiresAt=row.expiresAt=new Date(0);
  await expect(reserveCreditLots(db,db.owner,1)).rejects.toThrow("INSUFFICIENT_CREDITS");
  await maintainInviteRewards(db);
  await maintainInviteRewards(db);
  await reverseCommission(db,order,1000);
  expect(db.creditTransaction.rows.map(t=>t.amount)).toEqual([11,-11]);
  expect(creditTotals(row)).toEqual({granted:11,reversed:0,expired:11,netCredits:0});
  expect(outstandingCreditRefund(row)).toBe(0);
});
it("uses the personal cash rate on paid amount, including subscriptions, never both reward types",async()=>{
  const db=fixture("agent");
  db.config.commissionRateBps=2000;
  await recordPaidCommission(db,order);
  db.owner.agentCommissionRate=0.125;
  await recordPaidCommission(db,{...order,id:"sub",type:"subscription",currency:"usd"});
  db.owner.role="user";
  await recordPaidCommission(db,order);
  expect(db.inviteCommission.rows.map(r=>r.amountMinor)).toEqual([200,125]);
  expect(db.creditTransaction.rows).toHaveLength(0);
  expect((await pay(db,undefined)).amount).toBe(2);
  expect(db.inviteCommission.rows[1].status).toBe("pending");
});
it("protects partial settlement from retries and offsets only the overpaid part of refunds",async()=>{
  const db=fixture("agent");
  await recordPaidCommission(db,order);
  await expect(pay(db,40,key,"usd")).rejects.toThrow("NO_PAYABLE_COMMISSION");
  expect(await pay(db,40)).toMatchObject({amount:0.4,pendingAfter:0.6});
  expect(await pay(db,40)).toMatchObject({amount:0.4,pendingAfter:0.6});
  await expect(pay(db,41)).rejects.toThrow("IDEMPOTENCY_CONFLICT");
  await expect(pay(db,61,key+"2")).rejects.toThrow("INVALID_PAYOUT");
  await reverseCommission(db,order,500);
  expect(db.commissionAdjustment.rows).toHaveLength(0);
  expect(cashBalance(db.inviteCommission.rows[0],null,{amountMinor:40}).pendingCommission).toBe(0.10);
  for(const amount of [800,800,1000]) await reverseCommission(db,order,amount);
  expect(db.commissionAdjustment.rows.map(r=>r.amountMinor)).toEqual([-20,-20]);
  await recordPaidCommission(db,{...order,id:"new"});
  expect(await pay(db,undefined,key+"3")).toMatchObject({amount:0.6,pendingAfter:0});
  expect(db.agentCommissionSettlementLog.rows).toHaveLength(2);
  expect(db.inviteCommission.rows.every(r=>r.status==="settled")).toBe(true);
});
it("keeps all original commission history after a settled-order refund",async()=>{
  const db=fixture("agent");
  await recordPaidCommission(db,order);
  await pay(db,undefined);
  await reverseCommission(db,order,250);
  await reverseCommission(db,order,250);
  expect(db.inviteCommission.rows[0]).toMatchObject({status:"settled",settledMinor:100,reversedMinor:25});
  expect(db.commissionAdjustment.rows.map(r=>r.amountMinor)).toEqual([-25]);
});
it("allows audited supplementary binding only once, blocks cycles and repeated payouts",async()=>{
  const db=fixture("agent");
  const bind=(backfill, suffix="")=>manageInvitation(db,"admin",key+suffix,{action:"bind",reason:"核对原始邀请",agentId:"owner",email:db.buyer.email,backfill});
  db.buyer.inviterId=null; db.cycle=true;
  await expect(bind(false)).rejects.toThrow("INVITE_CYCLE");
  db.cycle=false; db.orders=[order];
  expect(await bind(true)).toMatchObject({count:1});
  expect(db.buyer).toMatchObject({inviterId:"owner",inviteSource:"admin"});
  expect(await bind(true)).toMatchObject({replayed:true});
  expect(await bind(true,"2")).toMatchObject({count:0});
  await expect(bind(false,"3")).rejects.toThrow("INVITEE_ALREADY_BOUND");
  expect(db.inviteCommission.rows).toHaveLength(1);
  await expect(manageInvitation(db,"admin",key+"4",{action:"settings",reason:"修改默认值",settings:db.config})).rejects.toThrow("ADMIN_SCOPE_DENIED");
});
it("lists masked invitees and never returns their full email or raw name in user reports",async()=>{
  const db=fixture();
  db.buyer.name="full-personal-name"; db.buyer._count={orders:2};
  db.user.count=()=>1;
  const report=await invitePage(db,"owner",{page:1,tab:"invitees",q:""});
  expect(report.rows[0]).toMatchObject({emailMasked:"n***@example.test",orderCount:2});
  expect(JSON.stringify(report)).not.toContain(db.buyer.name);
});
