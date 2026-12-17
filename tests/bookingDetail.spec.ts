import { test, expect } from './fixtures';
import type { BookingDetailPage } from './pages/bookingDetailPage';
import type {
  ExperienceDetailPage,
  GuestCategory,
  SupportedCurrency,
} from './pages/ExperienceDetailPage';
import {
  BOOKING_CONTACT_CASES,
  BOOKING_SUMMARY_GUEST_CASES,
  DIETARY_RESTRICTION_CASES,
  INVALID_CODE_PROMO,
  PAYMENT_METHOD_PROMO_CASES,
  PROMO_VOUCHER,
  VALID_CODE_PROMO,
  VALID_CONTACT,
} from './data/booking.data';
import { EXPERIENCE_DATA, type GuestCounts } from './data/experienceDetail.data';
import { buildSummaryDatePattern } from './utils/dateHelper';
import {
  calculateBreakdownTotal,
  calculateExpectedVoucherTotal,
  getCurrencyFormatPattern,
  parsePrice,
} from './utils/priceHelper';
import { expectRedBorder, expectRedBorders } from './utils/validationHelper';

interface DiscountedSummarySnapshot {
  subtotalText: string;
  discountText: string;
  totalAfterText: string;
  subtotal: number;
  discount: number;
  totalAfter: number;
}

async function goToCheckout(
  experienceDetailPage: ExperienceDetailPage,
  bookingDetailPage: BookingDetailPage,
  currency?: SupportedCurrency,
) {
  await experienceDetailPage.goto();
  if (currency) {
    await experienceDetailPage.selectCurrency(currency);
  }
  await experienceDetailPage.selectDateWithAvailableTimeSlots(
    EXPERIENCE_DATA.defaultFutureDaysAhead,
  );
  await experienceDetailPage.selectFirstTimeSlot();
  await experienceDetailPage.clickBookNow();

  await expect(bookingDetailPage.page).toHaveURL(/\/checkout/);
  await expect(bookingDetailPage.bookingDetailsHeading).toBeVisible();
}

async function waitForCheckoutTotal(
  bookingDetailPage: BookingDetailPage,
  currency: SupportedCurrency,
): Promise<{ totalText: string; total: number }> {
  let totalText = '';
  let total = 0;

  await expect(async () => {
    totalText = await bookingDetailPage.getSummaryAmountText('Total', currency);
    expect(totalText).toMatch(getCurrencyFormatPattern(currency));
    total = parsePrice(totalText);
    expect(total).toBeGreaterThan(0);
  }).toPass();

  return { totalText, total };
}

async function goToCheckoutWithJpyTotal(
  experienceDetailPage: ExperienceDetailPage,
  bookingDetailPage: BookingDetailPage,
  currency: SupportedCurrency,
): Promise<number> {
  await experienceDetailPage.goto();
  await experienceDetailPage.selectDateWithAvailableTimeSlots(
    EXPERIENCE_DATA.defaultFutureDaysAhead,
  );

  // 1. Read the base total in JPY on the experience page to verify ¥2,000 min spend and ¥500 discount
  await experienceDetailPage.selectCurrency('JPY');
  await expect(experienceDetailPage.topTotalPrice).toHaveText(getCurrencyFormatPattern('JPY'));
  const totalJpy = parsePrice(await experienceDetailPage.topTotalPrice.innerText());

  // 2. Switch to target currency (e.g. EUR) before clicking Book Now
  if (currency !== 'JPY') {
    await experienceDetailPage.selectCurrency(currency);
    await expect(experienceDetailPage.topTotalPrice).toHaveText(
      getCurrencyFormatPattern(currency),
    );
  }

  await experienceDetailPage.selectFirstTimeSlot();
  await experienceDetailPage.clickBookNow();

  await expect(bookingDetailPage.page).toHaveURL(/\/checkout/);
  await expect(bookingDetailPage.bookingDetailsHeading).toBeVisible();

  return totalJpy;
}

async function captureDiscountedSummary(
  bookingDetailPage: BookingDetailPage,
  currency: SupportedCurrency,
  totalBefore: number,
): Promise<DiscountedSummarySnapshot> {
  const snapshot: DiscountedSummarySnapshot = {
    subtotalText: '',
    discountText: '',
    totalAfterText: '',
    subtotal: 0,
    discount: 0,
    totalAfter: 0,
  };

  await expect(async () => {
    snapshot.subtotalText = await bookingDetailPage.getSummaryAmountText('Subtotal', currency);
    snapshot.discountText = await bookingDetailPage.getSummaryAmountText('Discount', currency);
    snapshot.totalAfterText = await bookingDetailPage.getSummaryAmountText('Total', currency);

    expect(snapshot.subtotalText).toMatch(getCurrencyFormatPattern(currency));
    expect(snapshot.discountText).toMatch(getCurrencyFormatPattern(currency, { negative: true }));
    expect(snapshot.totalAfterText).toMatch(getCurrencyFormatPattern(currency));

    snapshot.subtotal = parsePrice(snapshot.subtotalText);
    snapshot.discount = parsePrice(snapshot.discountText);
    snapshot.totalAfter = parsePrice(snapshot.totalAfterText);

    expect(snapshot.subtotal).toBe(totalBefore);
    expect(snapshot.discount).toBeGreaterThan(0);
    expect(snapshot.totalAfter).toBeLessThan(totalBefore);
  }).toPass();

  return snapshot;
}

function guestSummaryRowPattern(category: GuestCategory, count: number): RegExp {
  switch (category) {
    case 'Adult':
      return new RegExp(`^${count}\\s+Adults?$`);
    case 'Child':
      return new RegExp(`^${count}\\s+Child(?:ren)?$`);
    case 'Infant':
      return new RegExp(`^${count}\\s+Infants?$`);
  }
}

async function expectSummaryGuestCounts(
  bookingDetailPage: BookingDetailPage,
  { adults, children = 0, infants = 0 }: GuestCounts,
) {
  const entries: Array<[GuestCategory, number]> = [
    ['Adult', adults],
    ['Child', children],
    ['Infant', infants],
  ];
  const expectedRowCount = entries.filter(([, count]) => count > 0).length;

  await expect(bookingDetailPage.summaryGuestRows).toHaveCount(expectedRowCount);

  for (const [category, count] of entries) {
    if (count > 0) {
      await expect(bookingDetailPage.summaryGuestRow(category)).toHaveText(
        guestSummaryRowPattern(category, count),
      );
    } else {
      await expect(bookingDetailPage.summaryGuestRow(category)).toBeHidden();
    }
  }
}

function buildTimeSlotPattern(slot: string): RegExp {
  const match = slot.trim().match(/^0?(\d{1,2}):(\d{2})\s?([AP]M)$/i);
  if (!match) {
    throw new Error(`Unexpected time slot format: "${slot}"`);
  }

  const hourNum = Number(match[1]);
  const hourPattern = hourNum < 10 ? `0?${hourNum}` : String(hourNum);
  const minute = match[2];
  const meridiem = match[3].toUpperCase();
  return new RegExp(`^${hourPattern}:${minute}\\s?${meridiem}$`, 'i');
}

async function captureExperiencePrice(
  experienceDetailPage: ExperienceDetailPage,
  currency: SupportedCurrency,
  { adults, children = 0, infants = 0 }: GuestCounts,
): Promise<{ experienceTotalText: string; experienceTotal: number; breakdownTotal: number }> {
  await expect(experienceDetailPage.topTotalPrice).toBeVisible();
  await expect(experienceDetailPage.bottomTotalPrice).toBeVisible();

  const expectedLineCount = [adults, children, infants].filter((count) => count > 0).length;
  await expect(experienceDetailPage.priceBreakdownLines).toHaveCount(expectedLineCount);

  let experienceTotalText = '';
  let experienceTotal = 0;
  let breakdownTotal = 0;

  await expect(async () => {
    experienceTotalText = (await experienceDetailPage.topTotalPrice.innerText()).trim();
    expect(experienceTotalText).toMatch(getCurrencyFormatPattern(currency));
    await expect(experienceDetailPage.bottomTotalPrice).toHaveText(experienceTotalText);

    const lines = await experienceDetailPage.priceBreakdownLines.allInnerTexts();
    breakdownTotal = calculateBreakdownTotal(lines);
    experienceTotal = parsePrice(experienceTotalText);
    expect(Math.abs(experienceTotal - breakdownTotal)).toBeLessThanOrEqual(
      EXPERIENCE_DATA.priceRoundingTolerance,
    );
  }).toPass();

  return { experienceTotalText, experienceTotal, breakdownTotal };
}

test.describe('Booking functionality', () => {
  test.beforeEach(async ({ experienceDetailPage, bookingDetailPage }) => {
    await goToCheckout(experienceDetailPage, bookingDetailPage);
  });

  test.describe('Contact information', () => {
    for (const {
      name,
      isValid,
      expectedErrorFields,
      expectRequiredErrors,
      ...contactDetails
    } of BOOKING_CONTACT_CASES) {
      test(`Handles contact submission: ${name}`, async ({ bookingDetailPage }) => {
        await bookingDetailPage.fillContactInformation(contactDetails);
        await bookingDetailPage.continue();

        if (isValid) {
          await expect(bookingDetailPage.paymentMethodHeading).toBeVisible();
        } else {
          await expect(bookingDetailPage.requiredWarningHeading).toBeVisible();
          await expect(bookingDetailPage.paymentMethodHeading).toBeHidden();
          if (expectRequiredErrors) {
            await expect(bookingDetailPage.requiredFieldErrors.first()).toBeVisible();
          }
          if (expectedErrorFields?.length) {
            await expectRedBorders(
              expectedErrorFields.map((field) => bookingDetailPage.getContactFieldTarget(field)),
            );
          }
        }
      });
    }
  });

  test.describe('Dietary restrictions', () => {
    test.beforeEach(async ({ bookingDetailPage }) => {
      // Runs right after the outer beforeEach (which already navigated to /checkout)
      await bookingDetailPage.fillContactInformation(VALID_CONTACT);
    });

    for (const { name, choice, canContinue } of DIETARY_RESTRICTION_CASES) {
      test(`Handles dietary restrictions when ${name}`, async ({ bookingDetailPage }) => {
        await expect(bookingDetailPage.dietarySection).toBeVisible();
        if (choice) {
          await bookingDetailPage.selectDietaryRestriction(choice);
        }
        await bookingDetailPage.continue();

        if (canContinue) {
          await expect(bookingDetailPage.requiredWarningHeading).toBeHidden();
          await expect(bookingDetailPage.paymentMethodHeading).toBeVisible();
        } else {
          await expect(bookingDetailPage.requiredWarningHeading).toBeVisible();
          await expect(bookingDetailPage.paymentMethodHeading).toBeHidden();
        }
      });
    }
  });
});

test.describe('Booking summary information', () => {
  for (const { name, adults, children, infants, isDefault } of BOOKING_SUMMARY_GUEST_CASES) {
    test(`Displays matching guests, date, time, and EUR total for ${name}`, async ({
      experienceDetailPage,
      bookingDetailPage,
    }) => {
      const currency: SupportedCurrency = 'EUR';
      const guests: GuestCounts = { adults, children, infants };

      const { selectedDate, selectedSlot, experienceTotal, breakdownTotal } = await test.step(
        `Configure ${name} in EUR and proceed to checkout`,
        async () => {
          await experienceDetailPage.goto();
          await experienceDetailPage.selectCurrency(currency);

          if (isDefault) {
            await expect(experienceDetailPage.guestButton).toHaveAccessibleName(
              `Guest Adult x${adults}`,
            );
          } else {
            await experienceDetailPage.setGuests(guests);
            await experienceDetailPage.applyGuests();
          }

          const date = await experienceDetailPage.selectDateWithAvailableTimeSlots(
            EXPERIENCE_DATA.defaultFutureDaysAhead,
          );
          const slot = await experienceDetailPage.selectFirstTimeSlot();
          const prices = await captureExperiencePrice(experienceDetailPage, currency, guests);

          await experienceDetailPage.clickBookNow();
          await expect(bookingDetailPage.page).toHaveURL(/\/checkout/);
          await expect(bookingDetailPage.bookingDetailsHeading).toBeVisible();

          return { selectedDate: date, selectedSlot: slot, ...prices };
        },
      );

      await test.step(
        `Verify summary guests, date, time slot, and EUR total for ${name}`,
        async () => {
          await expect(bookingDetailPage.bookingSummarySection).toBeVisible();
          await expectSummaryGuestCounts(bookingDetailPage, guests);

          await expect(bookingDetailPage.summaryDate).toBeVisible();
          await expect(bookingDetailPage.summaryDate).toHaveText(/^[A-Z][a-z]+ \d{1,2} \d{4}$/);
          await expect(bookingDetailPage.summaryDate).toHaveText(
            buildSummaryDatePattern(selectedDate),
          );

          await expect(bookingDetailPage.summaryTime).toBeVisible();
          await expect(bookingDetailPage.summaryTime).toHaveText(/^\d{1,2}:\d{2}\s?[AP]M$/);
          await expect(bookingDetailPage.summaryTime).toHaveText(
            buildTimeSlotPattern(selectedSlot),
          );

          await expect(bookingDetailPage.summaryAmount('Total', currency)).toHaveText(
            getCurrencyFormatPattern(currency),
          );

          await expect(async () => {
            const checkoutTotalText = await bookingDetailPage.getSummaryAmountText(
              'Total',
              currency,
            );
            expect(checkoutTotalText).toMatch(getCurrencyFormatPattern(currency));

            const checkoutTotal = parsePrice(checkoutTotalText);
            expect(checkoutTotal).toBe(experienceTotal);
            expect(Math.abs(checkoutTotal - breakdownTotal)).toBeLessThanOrEqual(
              EXPERIENCE_DATA.priceRoundingTolerance,
            );
          }).toPass();
        },
      );
    });
  }
});

test.describe('Promo code functionality', () => {
  for (const code of VALID_CODE_PROMO) {
    test(`Applies valid promo code (${code}) and verifies Discount (EUR) and total`, async ({
      experienceDetailPage,
      bookingDetailPage,
    }) => {
      const { currency, discountJpy, minSpendJpy, fxMarkupTolerance, roundingTolerance } =
        PROMO_VOUCHER;
      const totalJpy = await goToCheckoutWithJpyTotal(
        experienceDetailPage,
        bookingDetailPage,
        currency,
      );

      // 1. Confirm the order meets the ¥2,000 minimum spend requirement
      expect(totalJpy).toBeGreaterThanOrEqual(minSpendJpy);

      // 2. Wait for checkout Total (EUR) to hydrate before applying the voucher
      const { total: totalBefore } = await waitForCheckoutTotal(bookingDetailPage, currency);
      await expect(bookingDetailPage.subtotalLabel(currency)).toBeHidden();
      await expect(bookingDetailPage.discountLabel(currency)).toBeHidden();

      // 3. Apply the voucher and verify uppercase badge, Subtotal, and Discount (EUR)
      await bookingDetailPage.applyPromoCode(code);
      await expect(bookingDetailPage.appliedPromoBadge(PROMO_VOUCHER.code)).toBeVisible();
      await expect(bookingDetailPage.subtotalLabel(currency)).toBeVisible();
      await expect(bookingDetailPage.discountLabel(currency)).toBeVisible();

      // 4. Calculate expected EUR discount (¥500 with ~2–3% FX markup) and verify final total
      const { expectedDiscount, expectedTotalAfter } = calculateExpectedVoucherTotal({
        totalBefore,
        totalJpy,
        discountJpy,
        minSpendJpy,
      });
      const discountTolerance = Math.max(roundingTolerance, expectedDiscount * fxMarkupTolerance);
      const { discount: displayedDiscount, totalAfter } = await captureDiscountedSummary(
        bookingDetailPage,
        currency,
        totalBefore,
      );

      expect(Math.abs(displayedDiscount - expectedDiscount)).toBeLessThanOrEqual(discountTolerance);
      expect(Math.abs(totalAfter - (totalBefore - displayedDiscount))).toBeLessThanOrEqual(
        roundingTolerance,
      );
      expect(Math.abs(totalAfter - expectedTotalAfter)).toBeLessThanOrEqual(
        discountTolerance + roundingTolerance,
      );
    });
  }

  for (const code of INVALID_CODE_PROMO) {
    test(`Rejects invalid promo code (${code}) without applying Discount (EUR)`, async ({
      experienceDetailPage,
      bookingDetailPage,
    }) => {
      const { currency } = PROMO_VOUCHER;
      await goToCheckout(experienceDetailPage, bookingDetailPage, currency);
      const { total: totalBefore } = await waitForCheckoutTotal(bookingDetailPage, currency);

      // Waits for the promo validation API call to complete before asserting error UI and unchanged totals
      await bookingDetailPage.applyPromoCode(code);

      await expect(bookingDetailPage.promoErrorMessage).toBeVisible();
      await expectRedBorder(bookingDetailPage.promoCode, 'Promotional code', { soft: false });
      await expect(bookingDetailPage.discountLabel(currency)).toBeHidden();
      await expect(bookingDetailPage.subtotalLabel(currency)).toBeHidden();
      await expect
        .poll(() => bookingDetailPage.getSummaryAmount('Total', currency))
        .toBe(totalBefore);
    });
  }

  test('Restores original total and removes subtotal and discount after deleting promo code', async ({
    experienceDetailPage,
    bookingDetailPage,
  }) => {
    const { currency } = PROMO_VOUCHER;
    await goToCheckout(experienceDetailPage, bookingDetailPage, currency);
    const { total: totalBefore } = await waitForCheckoutTotal(bookingDetailPage, currency);

    await test.step('Apply valid promo code and confirm discounted summary', async () => {
      await bookingDetailPage.applyPromoCode(PROMO_VOUCHER.code);
      await expect(bookingDetailPage.appliedPromoBadge(PROMO_VOUCHER.code)).toBeVisible();
      await expect(bookingDetailPage.subtotalLabel(currency)).toBeVisible();
      await expect(bookingDetailPage.discountLabel(currency)).toBeVisible();
      await expect
        .poll(() => bookingDetailPage.getSummaryAmount('Total', currency))
        .toBeLessThan(totalBefore);
    });

    await test.step('Remove promo code and confirm original total is restored', async () => {
      await bookingDetailPage.removePromoCode();

      await expect(bookingDetailPage.appliedPromoBadge(PROMO_VOUCHER.code)).toBeHidden();
      await expect(bookingDetailPage.subtotalLabel(currency)).toBeHidden();
      await expect(bookingDetailPage.discountLabel(currency)).toBeHidden();
      await expect
        .poll(() => bookingDetailPage.getSummaryAmount('Total', currency))
        .toBe(totalBefore);
    });
  });

  test.describe('Payment method summary consistency', () => {
    for (const { name, applyPromo } of PAYMENT_METHOD_PROMO_CASES) {
      test(`Preserves matching totals on payment method ${name}`, async ({
        experienceDetailPage,
        bookingDetailPage,
      }) => {
        const { currency } = PROMO_VOUCHER;
        await goToCheckout(experienceDetailPage, bookingDetailPage, currency);
        const { totalText: totalBeforeText, total: totalBefore } = await waitForCheckoutTotal(
          bookingDetailPage,
          currency,
        );

        let discountedSummary: DiscountedSummarySnapshot | undefined;

        await test.step(`Fill contact information ${name}`, async () => {
          await bookingDetailPage.fillContactInformation(VALID_CONTACT);

          if (applyPromo) {
            await bookingDetailPage.applyPromoCode(PROMO_VOUCHER.code);
            await expect(bookingDetailPage.appliedPromoBadge(PROMO_VOUCHER.code)).toBeVisible();
            await expect(bookingDetailPage.subtotalLabel(currency)).toBeVisible();
            await expect(bookingDetailPage.discountLabel(currency)).toBeVisible();
            discountedSummary = await captureDiscountedSummary(
              bookingDetailPage,
              currency,
              totalBefore,
            );
          } else {
            await expect(bookingDetailPage.subtotalLabel(currency)).toBeHidden();
            await expect(bookingDetailPage.discountLabel(currency)).toBeHidden();
          }

          await bookingDetailPage.continue();
        });

        await test.step(`Verify payment method preserves summary ${name}`, async () => {
          await expect(bookingDetailPage.paymentMethodHeading).toBeVisible();

          if (discountedSummary) {
            await expect(bookingDetailPage.subtotalLabel(currency)).toBeVisible();
            await expect(bookingDetailPage.discountLabel(currency)).toBeVisible();
            await expect(bookingDetailPage.summaryAmount('Subtotal', currency)).toHaveText(
              discountedSummary.subtotalText,
            );
            await expect(bookingDetailPage.summaryAmount('Discount', currency)).toHaveText(
              discountedSummary.discountText,
            );
            await expect(bookingDetailPage.summaryAmount('Total', currency)).toHaveText(
              discountedSummary.totalAfterText,
            );
            await expect
              .poll(() => bookingDetailPage.getSummaryAmount('Subtotal', currency))
              .toBe(discountedSummary.subtotal);
            await expect
              .poll(() => bookingDetailPage.getSummaryAmount('Discount', currency))
              .toBe(discountedSummary.discount);
            await expect
              .poll(() => bookingDetailPage.getSummaryAmount('Total', currency))
              .toBe(discountedSummary.totalAfter);
          } else {
            await expect(bookingDetailPage.subtotalLabel(currency)).toBeHidden();
            await expect(bookingDetailPage.discountLabel(currency)).toBeHidden();
            await expect(bookingDetailPage.summaryAmount('Total', currency)).toHaveText(
              totalBeforeText,
            );
            await expect
              .poll(() => bookingDetailPage.getSummaryAmount('Total', currency))
              .toBe(totalBefore);
          }
        });
      });
    }
  });
});
