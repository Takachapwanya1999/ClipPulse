import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateEarningsCents,
  centsToDecimal,
  decimalToCents,
} from "./cpm";

test("calculates CPM earnings in cents with half-up rounding", () => {
  assert.equal(calculateEarningsCents(1_000, "5.00"), 500);
  assert.equal(calculateEarningsCents(750, "2.5"), 188);
  assert.equal(calculateEarningsCents(0, "20"), 0);
});

test("converts money values without floating-point rounding", () => {
  assert.equal(decimalToCents("123.40"), 12_340);
  assert.equal(centsToDecimal(12_340), "123.40");
  assert.throws(() => decimalToCents("1.001"), RangeError);
});

test("rejects view counts outside the persisted integer range", () => {
  assert.throws(() => calculateEarningsCents(-1, "5"), RangeError);
  assert.throws(() => calculateEarningsCents(2_147_483_648, "5"), RangeError);
});
