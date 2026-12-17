/**
 * Parse a formatted currency string (e.g., "US$1,551.90", "¥69,000", "-€2.96")
 * into its unsigned numeric magnitude.
 *
 * Throws if the string does not contain a valid numeric price so unrendered or
 * broken locators never silently evaluate to `0` or `NaN`.
 */
export function parsePrice(text: string): number {
  const trimmed = text.trim();
  const match = trimmed.match(/\d[\d,]*(?:\.\d+)?/);
  if (!match) {
    throw new Error(`Unable to parse numeric price from "${text}"`);
  }

  const value = Number(match[0].replace(/,/g, ''));
  if (!Number.isFinite(value)) {
    throw new Error(`Parsed non-finite price from "${text}"`);
  }

  return value;
}

/**
 * Sum displayed breakdown lines like "2 Adults x US$445.21" or "1 Child x US$394.33".
 *
 * Note: byFood converts base JPY prices to other currencies with a ~2–3% FX markup
 * and rounds on the combined total, so callers should allow a small rounding tolerance (~0.05).
 */
export function calculateBreakdownTotal(lines: string[]): number {
  if (lines.length === 0) {
    throw new Error('Cannot calculate breakdown total from an empty list of lines');
  }

  let total = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const match = line.match(/^(\d+)\s+.+?\s+[x×]\s+(.+)$/i);
    if (!match) {
      throw new Error(`Unexpected price breakdown format: "${rawLine}"`);
    }
    total += Number(match[1]) * parsePrice(match[2]);
  }

  return total;
}

export interface VoucherCalculationInput {
  totalBefore: number;
  totalJpy: number;
  discountJpy: number;
  minSpendJpy: number;
}

/**
 * Calculate expected voucher discount and final total in the displayed currency (e.g., EUR).
 *
 * - Discount applies only when `totalJpy >= minSpendJpy` (e.g., ¥2,000).
 * - Derives the live JPY -> displayed currency rate from `totalBefore / totalJpy`,
 *   which already includes byFood's ~2–3% FX conversion markup.
 */
export function calculateExpectedVoucherTotal({
  totalBefore,
  totalJpy,
  discountJpy,
  minSpendJpy,
}: VoucherCalculationInput) {
  if (!Number.isFinite(totalBefore) || totalBefore <= 0) {
    throw new Error(`Expected positive totalBefore, received ${totalBefore}`);
  }
  if (!Number.isFinite(totalJpy) || totalJpy <= 0) {
    throw new Error(`Expected positive totalJpy, received ${totalJpy}`);
  }
  if (!Number.isFinite(discountJpy) || discountJpy < 0) {
    throw new Error(`Expected non-negative discountJpy, received ${discountJpy}`);
  }

  if (totalJpy < minSpendJpy) {
    return {
      isEligible: false,
      expectedDiscount: 0,
      expectedTotalAfter: totalBefore,
    };
  }

  const conversionRate = totalBefore / totalJpy;
  const expectedDiscount = Math.min(totalBefore, discountJpy * conversionRate);
  const expectedTotalAfter = Math.max(0, totalBefore - expectedDiscount);

  return {
    isEligible: true,
    expectedDiscount,
    expectedTotalAfter,
  };
}

export type CurrencyCode = 'JPY' | 'EUR' | 'USD';

export interface CurrencyFormatOptions {
  negative?: boolean;
}

/**
 * Build a strict RegExp validating currency display formats:
 * - `EUR`: `€828.14`, `€1,508.40` (negative: `-€2.96`)
 * - `USD`: `US$890.43`, `US$1,551.90` (negative: `-US$3.25`)
 * - `JPY`: `¥69,000`, `¥500` (negative: `-¥500`)
 */
export function getCurrencyFormatPattern(
  currency: CurrencyCode,
  { negative = false }: CurrencyFormatOptions = {},
): RegExp {
  const sign = negative ? '[-−]\\s?' : '';

  switch (currency) {
    case 'EUR':
      return new RegExp(`^${sign}€\\d{1,3}(?:,\\d{3})*\\.\\d{2}$`);
    case 'USD':
      return new RegExp(`^${sign}US\\$\\d{1,3}(?:,\\d{3})*\\.\\d{2}$`);
    case 'JPY':
      return new RegExp(`^${sign}¥\\d{1,3}(?:,\\d{3})*$`);
  }
}
