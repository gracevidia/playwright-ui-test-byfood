import { expect, type Locator, type Page, type Response } from '@playwright/test';
import {
  EXPERIENCE_DATA,
  type GuestCounts,
  type GuestWarningKey,
} from '../data/experienceDetail.data';
import { getFutureDate, type CalendarDateInfo } from '../utils/dateHelper';

export type { GuestCounts };

export type GuestCategory = 'Adult' | 'Child' | 'Infant';
export type SupportedCurrency = 'EUR' | 'USD' | 'JPY';

export interface SelectDateWithTimeSlotsOptions {
  /** Minimum number of time slots required on the chosen date (use 2 when testing unselected-slot state). */
  minSlots?: number;
}

interface SnapshotGuestCounts {
  adults: number;
  children: number;
  infants: number;
}

/**
 * Matches the option-level time-slot API response (non-zero endTs AND non-zero optionId),
 * ignoring calendar availability (`/0/false/0/`) and parent summary (`/false/0/`) requests.
 */
const OPTION_TIME_SLOTS_URL =
  /\/api\/public\/events\/\d+\/\d+\/[1-9]\d*\/(?:true|false)\/[1-9]\d*\/\d+(?:\?.*)?$/;

const MONTH_YEAR_PATTERN = /^[A-Z][a-z]+ \d{4}$/;
const PRICE_AMOUNT_PATTERN = /^(?:\D+\s?)?\d[\d,.]*$/;

export class ExperienceDetailPage {
  static readonly DEFAULT_URL = EXPERIENCE_DATA.url;

  readonly page: Page;

  // Booking trigger controls
  readonly guestButton: Locator;
  readonly defaultGuestButton: Locator;
  readonly dateButton: Locator;
  readonly selectOptionButton: Locator;

  // Calendar controls
  readonly calendarContainer: Locator;
  readonly calendarMonthHeaders: Locator;
  readonly calendarNextMonthButton: Locator;
  readonly calendarPrevMonthButton: Locator;

  // Guest counter controls
  readonly increaseAdultButton: Locator;
  readonly decreaseAdultButton: Locator;
  readonly increaseChildButton: Locator;
  readonly decreaseChildButton: Locator;
  readonly increaseInfantButton: Locator;
  readonly decreaseInfantButton: Locator;
  readonly resetGuestsButton: Locator;
  readonly applyGuestsButton: Locator;

  // Options, time slots, and warnings
  readonly availableOptionsText: Locator;
  readonly optionsSection: Locator;
  readonly timeSlots: Locator;
  readonly firstTimeSlot: Locator;
  readonly loadingTimeSlotsMessage: Locator;
  readonly noTimeSlotsMessage: Locator;
  readonly bookNowButton: Locator;
  readonly addToCartButton: Locator;
  readonly warningHeading: Locator;
  readonly minGuestWarning: Locator;
  readonly adultRequiredWarning: Locator;
  readonly cartNotification: Locator;
  readonly cartIconContainer: Locator;
  readonly numberGuestWarning: Locator;

  // Pricing sections
  readonly topTotalPrice: Locator;
  readonly optionFooter: Locator;
  readonly bottomTotalPrice: Locator;
  readonly priceBreakdownLines: Locator;

  private guestCountsOnOpen: SnapshotGuestCounts | null = null;

  constructor(page: Page) {
    this.page = page;

    // Matches the Guest and Date trigger buttons in any state (e.g. "Date Add dates" or "Date Dec 18")
    this.guestButton = page.getByRole('button', { name: /^Guest\b/ });
    this.defaultGuestButton = page.getByRole('button', {
      name: `Guest Adult x${EXPERIENCE_DATA.defaultAdults}`,
    });
    this.dateButton = page.getByRole('button', { name: /^Date\b/ });
    // Option CTA text is plural ("Select Options"); filter visible to exclude the hidden mobile sticky bar
    this.selectOptionButton = page
      .getByText('Select Options', { exact: true })
      .filter({ visible: true });

    this.calendarContainer = page
      .locator('div')
      .filter({ has: page.getByRole('table').nth(1) })
      .filter({ has: page.locator('img[src*="chevron-right-bg.svg"]') })
      .last();
    this.calendarMonthHeaders = this.calendarContainer.getByText(MONTH_YEAR_PATTERN);
    this.calendarNextMonthButton = this.calendarContainer.locator(
      'img[src*="chevron-right-bg.svg"]',
    );
    this.calendarPrevMonthButton = this.calendarContainer.locator(
      'img[src*="chevron-left-bg.svg"]',
    );

    this.increaseAdultButton = page.getByRole('button', { name: 'Increase Adult' });
    this.decreaseAdultButton = page.getByRole('button', { name: 'Decrease Adult' });
    this.increaseChildButton = page.getByRole('button', { name: 'Increase Child' });
    this.decreaseChildButton = page.getByRole('button', { name: 'Decrease Child' });
    this.increaseInfantButton = page.getByRole('button', { name: 'Increase Infant' });
    this.decreaseInfantButton = page.getByRole('button', { name: 'Decrease Infant' });
    this.resetGuestsButton = page.getByRole('button', { name: 'Reset' });
    this.applyGuestsButton = page.getByText('Apply', { exact: true }).filter({ visible: true });

    this.availableOptionsText = page.getByText(/^Choose from \d+ available options?$/i);
    this.optionsSection = page
      .locator('div')
      .filter({ has: this.availableOptionsText })
      .filter({ has: page.getByText('Book Now', { exact: true }) })
      .last();
    this.timeSlots = this.optionsSection.getByText(/^\d{1,2}:\d{2}\s?[AP]M$/i);
    this.firstTimeSlot = this.timeSlots.first();
    this.loadingTimeSlotsMessage = this.optionsSection.getByText('Loading time slots');
    this.noTimeSlotsMessage = this.optionsSection
      .getByText('No available time slots', { exact: true })
      .first();

    this.warningHeading = page.getByText('Warning', { exact: true }).filter({ visible: true }).first();
    this.minGuestWarning = page
      .getByText(`Please select at least ${EXPERIENCE_DATA.minGuests} guest(s).`)
      .filter({ visible: true })
      .first();
    this.adultRequiredWarning = page
      .getByText('Please add a minimum of one adult to proceed.')
      .filter({ visible: true })
      .first();
    this.numberGuestWarning = page
      .getByText('Please select the number of guests before continuing.')
      .filter({ visible: true })
      .first();

    // Header renders both a hidden mobile copy and a visible desktop copy; filter to the visible one
    this.cartNotification = page
      .getByText('Item added to your cart', { exact: true })
      .filter({ visible: true });
    this.cartIconContainer = page
      .getByRole('banner')
      .getByRole('img', { name: 'cart' })
      .filter({ visible: true })
      .locator('..');

    this.topTotalPrice = page
      .getByText('Total', { exact: true })
      .locator('..')
      .getByText(PRICE_AMOUNT_PATTERN);

    // Scoped inside optionsSection with Book Now to exclude the hidden Price Details modal
    // and the hidden sticky floating <button>Book Now</button>
    this.optionFooter = this.optionsSection
      .locator('div')
      .filter({ has: page.getByText('All taxes and fees included', { exact: true }) })
      .filter({ has: page.getByText('Book Now', { exact: true }) })
      .last();
    // Option-card Add to Cart and Book Now are <div> elements (disabled via `disabled=""` + `pointer-events: none`)
    this.bookNowButton = this.optionFooter.getByText('Book Now', { exact: true });
    this.addToCartButton = this.optionFooter.getByText('Add to Cart', { exact: true });
    this.bottomTotalPrice = this.optionFooter.getByText(PRICE_AMOUNT_PATTERN).last();
    this.priceBreakdownLines = this.optionFooter.getByText(
      /^\d+ (?:Adults?|Child(?:ren)?|Infants?) x /,
    );
  }

  async goto(url = ExperienceDetailPage.DEFAULT_URL) {
    await this.page.goto(url);
  }

  async selectCurrency(currencyCode: SupportedCurrency) {
    await this.page
      .getByRole('button', { name: 'Language and Currency Settings' })
      .filter({ visible: true })
      .click();

    const dialog = this.page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Currency' }).click();
    await dialog.getByRole('button', { name: new RegExp(`\\b${currencyCode}\\b`) }).click();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    await expect(this.page.getByRole('button', { name: 'Select currency' })).toContainText(
      currencyCode,
    );
  }

  // --- Calendar helpers ---

  async openCalendar() {
    if (await this.getMonthTable(0).isVisible()) {
      return;
    }
    await this.dateButton.click();
    await expect(this.getMonthTable(0)).toBeVisible();
  }

  dateButtonWithLabel(label: string): Locator {
    return this.page.getByRole('button', { name: `Date ${label}` });
  }

  getMonthTable(monthIndex = 0): Locator {
    return this.page.getByRole('table').nth(monthIndex);
  }

  getDayCell(day: number, monthIndex = 0): Locator {
    const cells = this.getMonthTable(monthIndex).getByRole('cell', {
      name: String(day),
      exact: true,
    });
    // Previous-month overflow days are >= 23 (at the start); next-month overflow days are <= 6 (at the end).
    return day >= 23 ? cells.last() : cells.first();
  }

  /**
   * Wait until calendar availability (`includeDates`) finishes loading so enabled dates have `cursor: pointer`.
   */
  private async waitForCalendarAvailability() {
    await expect
      .poll(
        async () =>
          this.calendarContainer.locator('td').evaluateAll((cells) =>
            cells.some((cell) => getComputedStyle(cell).cursor === 'pointer'),
          ),
        {
          message: 'Waiting for calendar availability to load at least one selectable date',
          timeout: 10_000,
        },
      )
      .toBe(true);
  }

  /**
   * Resolve which of the two visible calendar tables (`0` or `1`) renders `date.monthYear`,
   * paging forward/backward when the calendar's base month has shifted or the date is >1 month ahead.
   */
  private async resolveMonthTableIndex(date: CalendarDateInfo): Promise<number> {
    await this.openCalendar();

    for (let step = 0; step < 12; step++) {
      const headers = (await this.calendarMonthHeaders.allInnerTexts()).map((h) => h.trim());
      const index = headers.indexOf(date.monthYear);
      if (index !== -1) {
        return index;
      }

      const firstHeader = headers[0];
      if (!firstHeader) {
        throw new Error('Could not read calendar month headers.');
      }

      const displayedStart = new Date(`${firstHeader} 1`);
      const targetStart = new Date(date.year, date.month - 1, 1);
      const navButton =
        targetStart >= displayedStart ? this.calendarNextMonthButton : this.calendarPrevMonthButton;

      await navButton.click();
      await expect(this.calendarMonthHeaders.first()).not.toHaveText(firstHeader);
    }

    throw new Error(`Could not navigate calendar to ${date.monthYear}.`);
  }

  async selectDate(date: CalendarDateInfo) {
    const tableIndex = await this.resolveMonthTableIndex(date);
    await this.waitForCalendarAvailability();
    await this.getDayCell(date.day, tableIndex).click();
    await expect(this.dateButtonWithLabel(date.label)).toBeVisible();
  }

  /**
   * Select the first clickable (non-disabled) future date starting at `startDaysAhead`.
   */
  async selectFirstAvailableDate(
    startDaysAhead = EXPERIENCE_DATA.defaultFutureDaysAhead,
    maxDaysToTry = 14,
  ): Promise<CalendarDateInfo> {
    const referenceDate = new Date();

    for (let dayOffset = 0; dayOffset < maxDaysToTry; dayOffset++) {
      const date = getFutureDate(startDaysAhead + dayOffset, referenceDate);
      const tableIndex = await this.resolveMonthTableIndex(date);
      await this.waitForCalendarAvailability();

      const dayCell = this.getDayCell(date.day, tableIndex);
      const cursor = await dayCell.evaluate((el) => getComputedStyle(el).cursor);
      if (cursor !== 'pointer') {
        continue;
      }

      await dayCell.click();
      await expect(this.dateButtonWithLabel(date.label)).toBeVisible();
      return date;
    }

    throw new Error(`No selectable calendar dates found within ${maxDaysToTry} days.`);
  }

  private assertTimeSlotsResponseOk(response: Response) {
    const status = response.status();
    const cfMitigated = response.headers()['cf-mitigated'];

    if (status === 403 && cfMitigated === 'challenge') {
      throw new Error(
        `Cloudflare bot challenge (HTTP 403, cf-mitigated: challenge) blocked time-slot API: ${response.url()}. ` +
          'Configure a sanctioned Cloudflare WAF Skip rule / staging header (CF_ACCESS_* or CF_WAF_BYPASS_HEADER_*) or run against an unchallenged BASE_URL.',
      );
    }

    if (!response.ok()) {
      throw new Error(`Time-slot API returned HTTP ${status} for ${response.url()}.`);
    }
  }

  /**
   * Select a future date starting at `startDaysAhead`. Skips disabled dates and dates with
   * fewer than `minSlots` available time slots, failing fast if the events API is blocked (e.g. HTTP 403).
   */
  async selectDateWithAvailableTimeSlots(
    startDaysAhead = EXPERIENCE_DATA.defaultFutureDaysAhead,
    maxDaysToTry = 10,
    { minSlots = 1 }: SelectDateWithTimeSlotsOptions = {},
  ): Promise<CalendarDateInfo> {
    const referenceDate = new Date();

    for (let dayOffset = 0; dayOffset < maxDaysToTry; dayOffset++) {
      const date = getFutureDate(startDaysAhead + dayOffset, referenceDate);
      const tableIndex = await this.resolveMonthTableIndex(date);
      await this.waitForCalendarAvailability();

      const dayCell = this.getDayCell(date.day, tableIndex);
      const cursor = await dayCell.evaluate((el) => getComputedStyle(el).cursor);
      if (cursor !== 'pointer') {
        continue;
      }

      // Wait specifically for the option-level time-slot API response (non-zero optionId & endTs)
      const [timeSlotsResponse] = await Promise.all([
        this.page.waitForResponse(
          (res) => res.request().method() === 'GET' && OPTION_TIME_SLOTS_URL.test(res.url()),
        ),
        dayCell.click(),
      ]);

      this.assertTimeSlotsResponseOk(timeSlotsResponse);

      await expect(this.dateButtonWithLabel(date.label)).toBeVisible();
      await expect(this.loadingTimeSlotsMessage).toBeHidden();

      const slotCount = await this.waitForTimeSlots();
      if (slotCount >= minSlots) {
        return date;
      }
    }

    throw new Error(
      `No date with at least ${minSlots} available time slot(s) found within ${maxDaysToTry} days.`,
    );
  }

  // --- Guest picker helpers ---

  categoryCount(category: GuestCategory): Locator {
    return this.page
      .getByRole('button', { name: `Decrease ${category}` })
      .locator('..')
      .locator('[aria-live="polite"]');
  }

  private async getCategoryCount(category: GuestCategory): Promise<number> {
    const rawText = (await this.categoryCount(category).innerText()).trim();
    const count = Number(rawText);
    if (!Number.isInteger(count) || count < 0) {
      throw new Error(`Unexpected ${category} guest count value: "${rawText}"`);
    }
    return count;
  }

  private async readAllGuestCounts(): Promise<SnapshotGuestCounts> {
    return {
      adults: await this.getCategoryCount('Adult'),
      children: await this.getCategoryCount('Child'),
      infants: await this.getCategoryCount('Infant'),
    };
  }

  async openGuestPicker() {
    if (!(await this.applyGuestsButton.isVisible())) {
      await this.guestButton.click();
      await expect(this.applyGuestsButton).toBeVisible();
    }
    if (this.guestCountsOnOpen === null) {
      this.guestCountsOnOpen = await this.readAllGuestCounts();
    }
  }

  private async adjustCategory(category: GuestCategory, delta: number) {
    const button =
      delta > 0
        ? this.page.getByRole('button', { name: `Increase ${category}` })
        : this.page.getByRole('button', { name: `Decrease ${category}` });

    for (let i = 0; i < Math.abs(delta); i++) {
      await button.click();
    }
  }

  /**
   * Open the guest picker (if not already open) and adjust counts dynamically from whatever
   * values are currently shown (default 2/0/0, after Reset 0/0/0, or any prior selection).
   * Leaves the guest picker open so callers can assert button states before calling applyGuests().
   */
  async setGuests({ adults, children = 0, infants = 0 }: GuestCounts) {
    if (adults < 0 || children < 0 || infants < 0) {
      throw new Error(`Guest counts must be non-negative: ${JSON.stringify({ adults, children, infants })}`);
    }

    await this.openGuestPicker();

    const current = await this.readAllGuestCounts();
    const deltas: Array<[GuestCategory, number]> = [
      ['Adult', adults - current.adults],
      ['Child', children - current.children],
      ['Infant', infants - current.infants],
    ];

    // Decrease any category first so total never prematurely hits the max guest cap
    for (const [category, delta] of deltas) {
      if (delta < 0) {
        await this.adjustCategory(category, delta);
      }
    }
    for (const [category, delta] of deltas) {
      if (delta > 0) {
        await this.adjustCategory(category, delta);
      }
    }
  }

  async applyGuests() {
    const current = await this.readAllGuestCounts();
    const countsChanged =
      this.guestCountsOnOpen === null ||
      current.adults !== this.guestCountsOnOpen.adults ||
      current.children !== this.guestCountsOnOpen.children ||
      current.infants !== this.guestCountsOnOpen.infants;

    await this.applyGuestsButton.click();
    await expect(this.applyGuestsButton).toBeHidden();
    this.guestCountsOnOpen = null;

    // byFood auto-opens the calendar ONLY when the applied guest counts actually changed
    if (countsChanged) {
      await expect(this.getMonthTable(0)).toBeVisible();
    }
  }

  async resetGuests() {
    await this.openGuestPicker();
    await this.resetGuestsButton.click();
    await expect(this.applyGuestsButton).toBeHidden();
    this.guestCountsOnOpen = null;
  }

  async selectGuestsAndAvailableDate(
    guests: GuestCounts,
    startDaysAhead = EXPERIENCE_DATA.defaultFutureDaysAhead,
  ): Promise<CalendarDateInfo> {
    await this.setGuests(guests);
    await this.applyGuests();
    return this.selectFirstAvailableDate(startDaysAhead);
  }

  // --- Time slots & booking helpers ---

  /**
   * Wait until time slots finish loading, returning the number of rendered time slots
   * (`0` if "No available time slots" is displayed).
   */
  async waitForTimeSlots(): Promise<number> {
    await expect(this.firstTimeSlot.or(this.noTimeSlotsMessage)).toBeVisible();
    return this.timeSlots.count();
  }

  async selectFirstTimeSlot(): Promise<string> {
    await expect(this.firstTimeSlot).toBeVisible();
    const slotText = (await this.firstTimeSlot.innerText()).trim();
    await this.firstTimeSlot.click();
    return slotText;
  }

  async clickBookNow() {
    await this.bookNowButton.click();
  }

  async clickAddToCart() {
    await this.addToCartButton.click();
  }

  async getCartCount(): Promise<number> {
    const text = (await this.cartIconContainer.innerText()).trim();
    if (!text) {
      return 0;
    }
    const count = Number(text);
    if (!Number.isInteger(count) || count < 0) {
      throw new Error(`Unexpected cart badge value: "${text}"`);
    }
    return count;
  }

  async selectOption() {
    await this.selectOptionButton.click();
  }

  getGuestWarning(key: GuestWarningKey): Locator {
    const warnings: Record<GuestWarningKey, Locator> = {
      minGuest: this.minGuestWarning,
      adultRequired: this.adultRequiredWarning,
      numberGuest: this.numberGuestWarning,
    };
    return warnings[key];
  }
}
