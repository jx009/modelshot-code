import { expect, it } from "vitest";
import { digestJson } from "../../src/lib/domain/generation/contracts.js";

it("gives the same digest whatever the key order", () => {
  expect(digestJson({ a: 1, b: 2 })).toBe(digestJson({ b: 2, a: 1 }));
  expect(digestJson({ a: [1, 2] })).not.toBe(digestJson({ a: [2, 1] }));
});
