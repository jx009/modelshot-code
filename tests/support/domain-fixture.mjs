import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { S3Client, CreateBucketCommand, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, DeleteBucketCommand } from "@aws-sdk/client-s3";
import { getTestEnvironment } from "./environment.mjs";
import { FakeProvider } from "./fake-provider.mjs";
import { createImage, assetUrl } from "../../src/lib/domain/assets/service.js";
import { claimOutput, finishOutput } from "../../src/lib/domain/generation/execution.js";
import { activeCycle, freeCycle, lockUser, reserveCreditLots } from "../../src/lib/domain/billing/ledger.js";

export async function domainFixture() {
  const environment = getTestEnvironment();
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: environment.databaseUrl, max: 25 }) });
  const client = new S3Client(environment.storage);
  const prefix = `domain-${randomUUID()}`;
  const keys = new Set();
  const users = [];
  await client.send(new CreateBucketCommand({ Bucket: prefix }));
  const store = {
    async put(key, body, contentType) { keys.add(key); await client.send(new PutObjectCommand({ Bucket: prefix, Key: key, Body: body, ContentType: contentType })); },
    async get(key) { const row = await client.send(new GetObjectCommand({ Bucket: prefix, Key: key })); return Buffer.from(await row.Body.transformToByteArray()); },
  };
  const provider = new FakeProvider();
  const image = Buffer.from((await provider.generate({})).imageBase64, "base64");
  return {
    db, store, image, environment,
    async user(credits = 100, quota = 0) {
      const user = await db.user.create({ data: { email: `${prefix}-${users.length}@modelshot.test`, credits } });
      users.push(user.id);
      await db.billingCycle.create({ data: { ...freeCycle(user.id), quota } });
      const asset = await createImage(user.id, image, {}, db, store);
      return { ...user, asset };
    },
    // Queues paid work the way a live submission does, without a canvas or supplier.
    async submit(user, { count = 1, channel = "credits", amount = 18 } = {}) {
      const ids = await db.$transaction(async tx => {
        const owner = await lockUser(tx, user.id), rows = [];
        const cycle = channel === "subscription" ? await activeCycle(tx, user.id, new Date(), true) : null;
        for (let index = 0; index < count; index++) {
          const id = randomUUID();
          await tx.tryOn.create({ data: { id, userId: user.id, requestId: randomUUID(), status: "queued", provider: "fixture", prompt: "Fixture image",
            personImage: "", clothesImage: assetUrl(user.asset.id), billingType: channel, creditCost: cycle ? 0 : amount,
            snapshot: { kind: "studio", tool: "edit", assetId: user.asset.id, params: { prompt: "Fixture image" } } } });
          const allocations = cycle ? [] : await reserveCreditLots(tx, owner, amount);
          await tx.creditReservation.create({ data: { userId: user.id, tryOnId: id, channel, amount: cycle ? 1 : amount, allocations, cycleId: cycle?.id || null } });
          await tx.assetReference.create({ data: { assetId: user.asset.id, entityId: id, kind: "generation_input" } });
          await tx.outboxEvent.create({ data: { businessKey: `generate:${id}:0`, kind: "generate", entityId: id } });
          rows.push(id);
        }
        if (cycle) await tx.billingCycle.update({ where: { id: cycle.id }, data: { reserved: { increment: count } } });
        return rows;
      });
      return { tryonId: ids[0], tryonIds: ids };
    },
    async deliver(id) {
      const claim = await claimOutput(id, db);
      const asset = await createImage(claim.output.userId, image, { id: `${id}_original`, kind: "original" }, db, store);
      await finishOutput(id, claim.output.fence, { asset }, db);
      return asset;
    },
    async cleanup() {
      const outputs = await db.tryOn.findMany({ where: { userId: { in: users } }, select: { id: true } });
      const ids = outputs.map(row => row.id);
      await db.processingStep.deleteMany({ where: { entityId: { in: ids } } });
      await db.outboxEvent.deleteMany({ where: { entityId: { in: ids } } });
      await db.generationAttempt.deleteMany({ where: { tryOnId: { in: ids } } });
      await db.creditReservation.deleteMany({ where: { userId: { in: users } } });
      await db.assetReference.deleteMany({ where: { asset: { userId: { in: users } } } });
      await db.libraryItem.deleteMany({ where: { userId: { in: users } } });
      await db.tryOn.deleteMany({ where: { userId: { in: users } } });
      await db.billingCycle.deleteMany({ where: { userId: { in: users } } });
      await db.asset.deleteMany({ where: { userId: { in: users } } });
      await db.creditLot.deleteMany({ where: { userId: { in: users } } });
      await db.commissionAdjustment.deleteMany({ where: { inviterId: { in: users } } });
      await db.inviteCommission.deleteMany({ where: { inviteeId: { in: users } } });
      await db.agentCommissionSettlementLog.deleteMany({ where: { agentId: { in: users } } });
      await db.adminAuditLog.deleteMany({ where: { adminId: { in: users } } });
      await db.order.deleteMany({ where: { userId: { in: users } } });
      await db.user.deleteMany({ where: { id: { in: users } } });
      for (const key of keys) await client.send(new DeleteObjectCommand({ Bucket: prefix, Key: key }));
      await client.send(new DeleteBucketCommand({ Bucket: prefix }));
      client.destroy();
      await db.$disconnect();
    },
  };
}
