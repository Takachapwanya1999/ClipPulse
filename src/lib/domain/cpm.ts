const CPM_RATE_SCALE = 10_000n;
const CENTS_PER_DOLLAR = 100n;
const VIEWS_PER_THOUSAND = 1_000n;
const MAX_DATABASE_INT = 2_147_483_647;

function parseCpmRate(cpmRate: string | number): bigint {
  const value = String(cpmRate);
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(value);

  if (!match) {
    throw new RangeError("CPM rate must be a non-negative decimal with at most 4 places.");
  }

  const fractionalPart = (match[2] ?? "").padEnd(4, "0");
  return BigInt(match[1]) * CPM_RATE_SCALE + BigInt(fractionalPart || "0");
}

export function calculateEarningsCents(
  verifiedViews: number,
  cpmRate: string | number,
): number {
  if (
    !Number.isSafeInteger(verifiedViews) ||
    verifiedViews < 0 ||
    verifiedViews > MAX_DATABASE_INT
  ) {
    throw new RangeError("Verified views must be a non-negative PostgreSQL integer.");
  }

  const scaledCpmRate = parseCpmRate(cpmRate);
  const numerator = BigInt(verifiedViews) * scaledCpmRate * CENTS_PER_DOLLAR;
  const denominator = CPM_RATE_SCALE * VIEWS_PER_THOUSAND;
  const roundedCents = (numerator + denominator / 2n) / denominator;

  if (roundedCents > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Calculated earnings exceed the safe integer range.");
  }

  return Number(roundedCents);
}

export function decimalToCents(amount: string): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount);
  if (!match) {
    throw new RangeError("Amount must be a non-negative decimal with at most 2 places.");
  }

  const cents = BigInt(match[1]) * CENTS_PER_DOLLAR +
    BigInt((match[2] ?? "").padEnd(2, "0") || "0");
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Amount exceeds the safe integer range.");
  }
  return Number(cents);
}

export function centsToDecimal(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new RangeError("Amount in cents must be a non-negative safe integer.");
  }
  const amount = BigInt(cents);
  const dollars = amount / CENTS_PER_DOLLAR;
  const remainder = String(amount % CENTS_PER_DOLLAR).padStart(2, "0");
  return `${dollars}.${remainder}`;
}
