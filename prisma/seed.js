/**
 * 种子数据：默认模型提供商
 * 幂等：重复跑不会重复插入，也不会改动后台里已保存的密钥
 *
 * 运行：node prisma/seed.js
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const providers = [
    { name: "openai", kind: "openai", displayName: "GPT Image 2", creditCost: 18, isActive: true, isDefault: true, priority: 1, costPerImage: 0.08 },
    { name: "gemini", kind: "gemini", displayName: "Gemini Flash Image", creditCost: 18, isActive: true, isDefault: false, priority: 2, costPerImage: 0.04 },
  ];
  for (const p of providers) {
    await prisma.modelProvider.upsert({
      where: { name: p.name },
      update: { kind: p.kind, priority: p.priority, costPerImage: p.costPerImage },
      create: p,
    });
  }
  console.log(`✅ Seed data created (providers: ${providers.length})`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
