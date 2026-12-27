import { prisma } from "@/lib/prisma";

// UTC calendar days. Each user is counted once even with multiple purchases.
// Keep different settlement currencies separate. No individual profiles leave the server.
export async function searchReport(db=prisma,now=Date.now()) {
  const start=new Date((Math.floor(now/86400000)-29)*86400000);
  const traffic=await db.searchArrival.groupBy({by:["source","landing"],where:{date:{gte:start}},_sum:{visits:true}});
  const signups=await db.$queryRaw`
    SELECT s."source",s."landing",count(DISTINCT s."userId")::int AS registered,
      count(DISTINCT o."userId")::int AS paid
    FROM "SearchSignup" s
    LEFT JOIN "Order" o ON o."userId"=s."userId" AND o.status IN ('paid','partially_refunded')
      AND o."amountMinor">o."refundedMinor" AND o."paidAt">=s."registeredAt"
    WHERE s."registeredAt">=${start}
    GROUP BY s."source",s."landing"`;
  const revenue=await db.$queryRaw`
    SELECT lower(o.currency) AS currency, sum(o."amountMinor"-o."refundedMinor")::text AS minor
    FROM "SearchSignup" s JOIN "Order" o ON o."userId"=s."userId"
    WHERE s."registeredAt">=${start} AND o.status IN ('paid','partially_refunded')
      AND o."paidAt">=s."registeredAt" AND o."amountMinor">o."refundedMinor"
    GROUP BY lower(o.currency)`;
  const grouped=new Map();
  function row({source,landing}) {
    const key=source+" "+landing;
    if(!grouped.has(key)) grouped.set(key,{source,landing,visits:0,registered:0,paid:0});
    return grouped.get(key);
  }
  for(const entry of traffic) row(entry).visits=entry._sum.visits;
  for(const entry of signups) Object.assign(row(entry),entry);
  return {start,revenue,rows:[...grouped.values()].sort((a,b)=>b.visits-a.visits)};
}
