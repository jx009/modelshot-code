import { expect, it } from "vitest";
import { recordType, recordDetail, orderStatus } from "../../src/lib/billing-records.js";

it("uses specific operations, meaningful refunds and no raw internal reason", () => {
  expect(recordType({ type: "consume", operation: "generate" }, "zh")).toBe("生图");
  expect(recordType({ type: "refund", operation: "inpaint" }, "zh")).toBe("局部修改 · 退款");
  expect(recordType({ type: "consume", operation: "ocr" }, "en")).toBe("Recognize text");
  expect(recordType({ type: "consume", operation: null }, "zh")).toBe("历史任务");
  expect(recordDetail({ type: "purchase", reason: "private-order-id" }, "zh")).toBe("支付成功，积分到账");
  expect(recordDetail({ type: "consume", reason: "capture", resolution: "2K" }, "zh")).toBe("已完成扣费 · 2K");
  expect(orderStatus({ status: "paid", refundedMinor: 100 }, "zh")).toBe("部分退款");
  expect(orderStatus({ status: "pending" }, "zh")).toBe("待支付");
});

it("describes grouped usage history by paid steps even when cost and count differ or the project was removed", () => {
  const row = { operation: "animation-production", type: "consume", amount: -22,
    production: { steps: 12, voiceOnly: false, version: 1 } };
  expect(recordType(row, "zh")).toBe("视频制作");
  expect(recordDetail(row, "zh")).toBe("V1 · 制作 12 步");
  expect(recordDetail(row, "en")).toBe("V1 · 12 production steps");
  expect(recordDetail({ ...row, production: { steps: 8 } }, "zh")).toBe("制作 8 步");
  expect(recordDetail({ ...row, production: { steps: 1, voiceOnly: true, version: 4 } }, "en")).toBe("V4 · 1 voice take");
});
