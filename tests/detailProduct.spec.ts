import { test, expect } from './fixtures';
import {
  EXPERIENCE_DATA,
  INVALID_GUEST_BOOKING_CASES,
  MAX_GUEST_CASES,
  PRICE_GUEST_CASES,
} from './data/experienceDetail.data';
import { getTodayDate } from './utils/dateHelper';
import { calculateBreakdownTotal, parsePrice } from './utils/priceHelper';

test.describe('Experience page and calendar', () => {
  test('Displays experience page title', async ({ page, experienceDetailPage }) => {
    await experienceDetailPage.goto();
    await expect(page).toHaveTitle(EXPERIENCE_DATA.title);
  });

  test('User cannot select past dates', async ({ experienceDetailPage }) => {
    const { day: today } = getTodayDate();
    test.skip(today === 1, 'No earlier dates in the active month');

    await experienceDetailPage.goto();
    await experienceDetailPage.openCalendar();

    for (let day = 1; day < today; day++) {
      const dayCell = experienceDetailPage.getDayCell(day);

      await expect.soft(dayCell).toHaveCSS('text-decoration-line', 'line-through');
      await expect.soft(dayCell).toHaveCSS('cursor', 'default');
      await expect.soft(dayCell).toHaveCSS('opacity', '0.4');
    }

    // Clicking a disabled past date must leave the date trigger unselected
    await experienceDetailPage.getDayCell(today - 1).click();
    await expect(experienceDetailPage.dateButton).toHaveAccessibleName('Date Add dates');
  });

  test('User can select current date', async ({ experienceDetailPage }) => {
    const today = getTodayDate();

    await experienceDetailPage.goto();
    await experienceDetailPage.openCalendar();

    const todayCell = experienceDetailPage.getDayCell(today.day);
    await expect(todayCell).toHaveCSS('cursor', 'pointer');
    await expect(todayCell).toHaveCSS('text-decoration-line', 'none');
    await todayCell.click();

    await expect(experienceDetailPage.dateButtonWithLabel(today.label)).toBeVisible();
  });

  test('User can select future date', async ({ experienceDetailPage }) => {
    await experienceDetailPage.goto();

    const selectedDate = await experienceDetailPage.selectFirstAvailableDate(
      EXPERIENCE_DATA.defaultFutureDaysAhead,
    );
    await expect(experienceDetailPage.dateButtonWithLabel(selectedDate.label)).toBeVisible();
  });
});

test.describe('Guest selection', () => {
  test('Displays default guest selection (2 Adults)', async ({ experienceDetailPage }) => {
    await experienceDetailPage.goto();
    await expect(experienceDetailPage.guestButton).toHaveAccessibleName(
      `Guest Adult x${EXPERIENCE_DATA.defaultAdults}`,
    );

    await experienceDetailPage.openGuestPicker();
    await expect(experienceDetailPage.categoryCount('Adult')).toHaveText(
      String(EXPERIENCE_DATA.defaultAdults),
    );
    await expect(experienceDetailPage.categoryCount('Child')).toHaveText('0');
    await expect(experienceDetailPage.categoryCount('Infant')).toHaveText('0');
  });

  test('Resets guest selection to zero', async ({ experienceDetailPage }) => {
    await experienceDetailPage.goto();
    await experienceDetailPage.setGuests({ adults: 3, children: 1 });
    await experienceDetailPage.resetGuests();

    // Clicking Reset zeroes all guest categories, closes the popup, and updates trigger to "Guest Add guests"
    await expect(experienceDetailPage.guestButton).toHaveAccessibleName('Guest Add guests');

    await experienceDetailPage.openGuestPicker();
    await expect(experienceDetailPage.categoryCount('Adult')).toHaveText('0');
    await expect(experienceDetailPage.categoryCount('Child')).toHaveText('0');
    await expect(experienceDetailPage.categoryCount('Infant')).toHaveText('0');
  });

  test.describe('Maximum guest limit (4 guests)', () => {
    for (const { name, adults, children, infants } of MAX_GUEST_CASES) {
      test(`Blocks adding guests beyond 4 with ${name}`, async ({ experienceDetailPage }) => {
        await experienceDetailPage.goto();
        await experienceDetailPage.setGuests({ adults, children, infants });

        await expect(experienceDetailPage.increaseAdultButton).toBeDisabled();
        await expect(experienceDetailPage.increaseChildButton).toBeDisabled();
        await expect(experienceDetailPage.increaseInfantButton).toBeDisabled();
      });
    }
  });

  test.describe('Invalid guest booking warnings', () => {
    for (const {
      name,
      adults,
      children,
      infants,
      warning,
      trigger,
    } of INVALID_GUEST_BOOKING_CASES) {
      test(`Blocks booking with ${name}`, async ({ page, experienceDetailPage }) => {
        await experienceDetailPage.goto();
        await experienceDetailPage.setGuests({ adults, children, infants });
        await experienceDetailPage.applyGuests();

        if (trigger === 'selectOption') {
          await experienceDetailPage.selectFirstAvailableDate(
            EXPERIENCE_DATA.defaultFutureDaysAhead,
          );
          await experienceDetailPage.selectOption();
        } else {
          const selectedDate = await experienceDetailPage.selectDateWithAvailableTimeSlots(
            EXPERIENCE_DATA.defaultFutureDaysAhead,
          );
          await expect(experienceDetailPage.dateButtonWithLabel(selectedDate.label)).toBeVisible();
          await expect(experienceDetailPage.availableOptionsText).toBeVisible();
          await experienceDetailPage.selectFirstTimeSlot();
          await experienceDetailPage.clickBookNow();
        }

        await expect(experienceDetailPage.warningHeading).toBeVisible();
        await expect(experienceDetailPage.getGuestWarning(warning)).toBeVisible();
        await expect(page).toHaveURL(/\/experiences\//);
      });
    }
  });
});

test.describe('Price calculation', () => {
  for (const { name, adults, children, infants } of PRICE_GUEST_CASES) {
    test(`Verifies total price for ${name}`, async ({ experienceDetailPage }) => {
      const totalGuests = adults + children + infants;
      expect(totalGuests).toBeGreaterThanOrEqual(EXPERIENCE_DATA.minGuests);
      expect(totalGuests).toBeLessThanOrEqual(EXPERIENCE_DATA.maxGuests);

      await experienceDetailPage.goto();
      await experienceDetailPage.selectGuestsAndAvailableDate(
        { adults, children, infants },
        EXPERIENCE_DATA.defaultFutureDaysAhead,
      );

      await expect(experienceDetailPage.topTotalPrice).toBeVisible();
      await expect(experienceDetailPage.bottomTotalPrice).toBeVisible();

      const expectedLineCount = [adults, children, infants].filter((count) => count > 0).length;
      await expect(experienceDetailPage.priceBreakdownLines).toHaveCount(expectedLineCount);

      await expect(async () => {
        const topTotalText = (await experienceDetailPage.topTotalPrice.innerText()).trim();
        await expect(experienceDetailPage.bottomTotalPrice).toHaveText(topTotalText);

        const lines = await experienceDetailPage.priceBreakdownLines.allInnerTexts();
        const expectedTotal = calculateBreakdownTotal(lines);
        expect(Math.abs(parsePrice(topTotalText) - expectedTotal)).toBeLessThanOrEqual(
          EXPERIENCE_DATA.priceRoundingTolerance,
        );
      }).toPass();
    });
  }
});

test.describe('Cart and booking actions', () => {
  test('Disables Add to Cart and Book Now when no time slot is selected', async ({
    experienceDetailPage,
  }) => {
    await experienceDetailPage.goto();
    // byFood auto-selects the slot when a date has only 1 time slot, so require >= 2 slots
    const selectedDate = await experienceDetailPage.selectDateWithAvailableTimeSlots(
      EXPERIENCE_DATA.defaultFutureDaysAhead,
      10,
      { minSlots: 2 },
    );

    await expect(experienceDetailPage.dateButtonWithLabel(selectedDate.label)).toBeVisible();
    await expect(experienceDetailPage.availableOptionsText).toBeVisible();

    // Option-card Add to Cart / Book Now are <div disabled=""> with pointer-events: none (not native <button>),
    // so Playwright's toBeDisabled() fails and toBeEnabled() falsely passes.
    await expect(experienceDetailPage.addToCartButton).toHaveAttribute('disabled', '');
    await expect(experienceDetailPage.addToCartButton).toHaveCSS('pointer-events', 'none');
    await expect(experienceDetailPage.bookNowButton).toHaveAttribute('disabled', '');
    await expect(experienceDetailPage.bookNowButton).toHaveCSS('pointer-events', 'none');
  });

  test.describe('With a selected time slot', () => {
    test.beforeEach(async ({ experienceDetailPage }) => {
      await experienceDetailPage.goto();
      // Default guest count is already 2 Adults; retries the next day if no time slots are available
      const selectedDate = await experienceDetailPage.selectDateWithAvailableTimeSlots(
        EXPERIENCE_DATA.defaultFutureDaysAhead,
      );

      await expect(experienceDetailPage.dateButtonWithLabel(selectedDate.label)).toBeVisible();
      await expect(experienceDetailPage.availableOptionsText).toBeVisible();
      await experienceDetailPage.selectFirstTimeSlot();
    });

    test('User can add experience to cart', async ({ experienceDetailPage }) => {
      // Capture current cart count dynamically so this works whether the cart starts empty or already has items
      const cartCountBefore = await experienceDetailPage.getCartCount();
      await experienceDetailPage.clickAddToCart();

      await expect(experienceDetailPage.cartNotification).toBeVisible();
      await expect(experienceDetailPage.cartIconContainer).toHaveText(String(cartCountBefore + 1));
    });

    test('User can proceed to checkout via Book Now', async ({
      page,
      experienceDetailPage,
      bookingDetailPage,
    }) => {
      await experienceDetailPage.clickBookNow();
      await expect(page).toHaveURL(/\/checkout/);
      await expect(bookingDetailPage.bookingDetailsHeading).toBeVisible();
    });
  });
});
