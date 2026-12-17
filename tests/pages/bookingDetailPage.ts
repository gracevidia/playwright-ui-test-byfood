import { expect, type Locator, type Page, type Response } from '@playwright/test';
import {
  PROMO_VOUCHER,
  type ContactDetails,
  type ContactFieldKey,
  type DietaryChoice,
  type GenderOption,
} from '../data/booking.data';
import { EXPERIENCE_DATA } from '../data/experienceDetail.data';
import type { GuestCategory, SupportedCurrency } from './ExperienceDetailPage';
import { parsePrice } from '../utils/priceHelper';
import type { RequiredFieldTarget } from '../utils/validationHelper';

export type { ContactDetails, ContactFieldKey, GenderOption };
export type SummaryAmountLabel = 'Total' | 'Subtotal' | 'Discount';

const SUMMARY_AMOUNT_PATTERN = /^[-−]?\s*(?:\D+\s?)?\d[\d,.]*$/;
const PROMO_API_URL_PATTERN = /\/api\/.*(?:coupon|promo|voucher)/i;

const SUMMARY_GUEST_PATTERNS: Record<GuestCategory, RegExp> = {
  Adult: /^\d+\s+Adults?$/,
  Child: /^\d+\s+Child(?:ren)?$/,
  Infant: /^\d+\s+Infants?$/,
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class BookingDetailPage {
  readonly page: Page;

  // Page headings
  readonly bookingDetailsHeading: Locator;

  // Contact Information form controls
  readonly fullName: Locator;
  readonly email: Locator;
  readonly gender: Locator;
  readonly phoneCountrySelect: Locator;
  readonly phoneNumberContainer: Locator;
  readonly phoneNumber: Locator;
  readonly requiredContactFields: RequiredFieldTarget[];

  // Booking summary controls
  readonly bookingSummarySection: Locator;
  readonly summaryDate: Locator;
  readonly summaryTime: Locator;
  readonly summaryGuestRows: Locator;

  // Promo controls
  readonly promoSection: Locator;
  readonly promoCode: Locator;
  readonly applyPromoButton: Locator;
  readonly promoErrorMessage: Locator;
  readonly removePromoButton: Locator;

  // Button & dietary controls
  readonly continueButton: Locator;
  readonly dietarySection: Locator;
  readonly yesDietaryOption: Locator;
  readonly noDietaryOption: Locator;

  // Warning, alert, and next-step headings
  readonly requiredWarningHeading: Locator;
  readonly requiredFieldErrors: Locator;
  readonly paymentMethodHeading: Locator;

  constructor(page: Page) {
    this.page = page;

    this.bookingDetailsHeading = page
      .getByText('Booking Details', { exact: true })
      .filter({ visible: true })
      .first();

    // Labels are rendered as <span> (not <label>), so scope inputs by their visible enclosing field container
    this.fullName = this.inputByLabelText('Full name');
    this.email = this.inputByLabelText('Email');
    this.gender = page.getByPlaceholder('Select gender').filter({ visible: true }).first();

    // Dietary Yes/No options are plain <div> elements (not <button>), so scope by text inside the visible section
    this.dietarySection = page
      .locator('div')
      .filter({ has: page.getByText('Dietary restrictions and allergies', { exact: true }) })
      .filter({ has: page.getByText('Yes', { exact: true }) })
      .filter({ has: page.getByText('No', { exact: true }) })
      .filter({ visible: true })
      .last();
    this.yesDietaryOption = this.dietarySection.getByText('Yes', { exact: true }).first();
    this.noDietaryOption = this.dietarySection.getByText('No', { exact: true }).first();

    // Right-hand Booking Summary (visible on both Step 1 Booking Details and Step 2 Payment Method)
    this.bookingSummarySection = page
      .locator('aside, div')
      .filter({ has: page.getByText(/^Total\s*\(\s*[A-Z]{3}\s*\)$/) })
      .filter({ has: page.getByText(EXPERIENCE_DATA.title) })
      .filter({ visible: true })
      .last();
    this.summaryDate = this.bookingSummarySection
      .getByText(/^[A-Z][a-z]+ \d{1,2} \d{4}$/)
      .filter({ visible: true })
      .first();
    this.summaryTime = this.bookingSummarySection
      .getByText(/^\d{1,2}:\d{2}\s?[AP]M$/i)
      .filter({ visible: true })
      .first();
    this.summaryGuestRows = this.bookingSummarySection
      .getByText(/^\d+\s+(?:Adults?|Child(?:ren)?|Infants?)$/)
      .filter({ visible: true });

    // Scope promo input and Apply button to the visible promo container to avoid matching other "Apply" controls
    this.promoSection = page
      .locator('div')
      .filter({ has: page.getByPlaceholder('Promotional code') })
      .filter({ has: page.getByText('Apply', { exact: true }) })
      .filter({ visible: true })
      .last();
    this.promoCode = this.promoSection.getByPlaceholder('Promotional code');
    this.applyPromoButton = this.promoSection.getByText('Apply', { exact: true });
    this.promoErrorMessage = page
      .getByText(PROMO_VOUCHER.invalidCodeMessage, { exact: true })
      .filter({ visible: true });
    this.removePromoButton = page
      .getByRole('button', { name: /remove promo|delete promo|remove coupon|delete coupon/i })
      .filter({ visible: true });

    // Phone number renders its red validation border on the wrapper containing the country combobox + tel input.
    // Note: role="combobox" does not expose its child <span> ("Select country") as an accessible name.
    this.phoneNumberContainer = page
      .locator('div')
      .filter({ has: page.getByRole('combobox') })
      .filter({ has: page.locator('input[type="tel"]') })
      .filter({ visible: true })
      .last();
    this.phoneCountrySelect = this.phoneNumberContainer.getByRole('combobox');
    this.phoneNumber = this.phoneNumberContainer.locator('input[type="tel"]');

    // All 4 required Contact Information fields whose border turns red when left empty
    this.requiredContactFields = [
      { name: 'Full name', locator: this.fullName },
      { name: 'Email', locator: this.email },
      { name: 'Gender', locator: this.gender },
      { name: 'Phone number', locator: this.phoneNumberContainer },
    ];

    this.continueButton = page.getByText('Continue', { exact: true }).filter({ visible: true });

    this.requiredWarningHeading = page
      .getByText('Almost done! Fill in the required details to continue.', { exact: true })
      .filter({ visible: true })
      .first();
    // Multiple required fields render "This field is required"; keep plural locator to avoid strict mode violations
    this.requiredFieldErrors = page
      .getByText('This field is required', { exact: true })
      .filter({ visible: true });
    this.paymentMethodHeading = page
      .getByText('Select your payment method', { exact: true })
      .filter({ visible: true });
  }

  private inputByLabelText(label: string): Locator {
    return this.page
      .locator('div')
      .filter({ has: this.page.getByText(label, { exact: true }) })
      .filter({ has: this.page.locator('input:not([type="hidden"])') })
      .filter({ visible: true })
      .last()
      .locator('input:not([type="hidden"])');
  }

  getContactFieldTarget(field: ContactFieldKey): RequiredFieldTarget {
    const targets: Record<ContactFieldKey, RequiredFieldTarget> = {
      fullName: { name: 'Full name', locator: this.fullName },
      email: { name: 'Email', locator: this.email },
      gender: { name: 'Gender', locator: this.gender },
      phoneNumber: { name: 'Phone number', locator: this.phoneNumberContainer },
    };
    return targets[field];
  }

  async continue() {
    await this.continueButton.click();
  }

  async selectGender(gender: GenderOption) {
    const option = this.page.getByText(gender, { exact: true }).filter({ visible: true }).first();

    // Clicking outside a valid Email fires `/api/auth/emailCheck` with a full-screen loading
    // overlay on mousedown that can swallow the first click on "Select gender".
    await expect(async () => {
      if (!(await option.isVisible())) {
        await this.gender.click();
      }
      await expect(option).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 10_000 });

    await option.click();
    await expect(this.gender).toHaveValue(gender);
  }

  async selectPhoneCountry(country: string) {
    const countryDialog = this.page.getByRole('dialog', { name: 'Select country' });

    await expect(async () => {
      if (!(await countryDialog.isVisible())) {
        await this.phoneCountrySelect.click();
      }
      await expect(countryDialog).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 10_000 });

    // Placeholder uses a Unicode ellipsis ("Search country…"), not three ASCII dots ("...")
    await countryDialog.getByPlaceholder('Search country').fill(country);
    await countryDialog
      .getByRole('option', { name: new RegExp(`^${escapeRegExp(country)}\\b`, 'i') })
      .first()
      .click();
    await expect(countryDialog).toBeHidden();
  }

  async fillContactInformation(contactDetails: ContactDetails) {
    // Order matters: phoneCountry must be selected before phoneNumber,
    // because <input type="tel"> stays disabled until a country code is chosen.
    const fieldActions: Array<{ value?: string; apply: (value: string) => Promise<void> }> = [
      { value: contactDetails.fullName, apply: (v) => this.fullName.fill(v) },
      { value: contactDetails.email, apply: (v) => this.email.fill(v) },
      { value: contactDetails.gender, apply: (v) => this.selectGender(v as GenderOption) },
      { value: contactDetails.phoneCountry, apply: (v) => this.selectPhoneCountry(v) },
      { value: contactDetails.phoneNumber, apply: (v) => this.phoneNumber.fill(v) },
    ];

    for (const { value, apply } of fieldActions) {
      if (value !== undefined && value !== '') {
        await apply(value);
      }
    }
  }

  async selectDietaryRestriction(choice: DietaryChoice) {
    const option = choice === 'Yes' ? this.yesDietaryOption : this.noDietaryOption;
    await option.click();
  }

  summaryGuestRow(category: GuestCategory): Locator {
    return this.bookingSummarySection
      .getByText(SUMMARY_GUEST_PATTERNS[category])
      .filter({ visible: true });
  }

  appliedPromoBadge(code: string): Locator {
    return this.page
      .getByText(code.trim().toUpperCase(), { exact: true })
      .filter({ visible: true });
  }

  private assertPromoResponseNotChallenged(response: Response) {
    if (response.status() === 403 && response.headers()['cf-mitigated'] === 'challenge') {
      throw new Error(
        `Cloudflare bot challenge (HTTP 403, cf-mitigated: challenge) blocked promo code API: ${response.url()}.`,
      );
    }
  }

  /**
   * Fill and submit a promotional code, waiting specifically for the promo/coupon API response
   * so unrelated calls (e.g. `/api/auth/emailCheck`) never race with promo validation.
   */
  async applyPromoCode(code: string): Promise<Response> {
    await this.promoCode.fill(code);

    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) =>
          PROMO_API_URL_PATTERN.test(res.url()) && res.request().method() !== 'OPTIONS',
      ),
      this.applyPromoButton.click(),
    ]);

    this.assertPromoResponseNotChallenged(response);

    return response;
  }

  /**
   * Remove an applied promotional code and wait for the delete/remove promo API call
   * and button removal to settle.
   */
  async removePromoCode(): Promise<Response> {
    await expect(this.removePromoButton).toBeVisible();

    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) =>
          PROMO_API_URL_PATTERN.test(res.url()) && res.request().method() !== 'OPTIONS',
      ),
      this.removePromoButton.click(),
    ]);

    this.assertPromoResponseNotChallenged(response);
    await expect(this.removePromoButton).toBeHidden();

    return response;
  }

  private summaryLabelPattern(label: SummaryAmountLabel, currency: SupportedCurrency): RegExp {
    const escapedCurrency = escapeRegExp(currency);
    if (label === 'Subtotal') {
      return new RegExp(`^Subtotal(?:\\s*\\(\\s*${escapedCurrency}\\s*\\))?$`);
    }
    return new RegExp(`^${label}\\s*\\(\\s*${escapedCurrency}\\s*\\)$`);
  }

  subtotalLabel(currency: SupportedCurrency = 'EUR'): Locator {
    return this.bookingSummarySection
      .getByText(this.summaryLabelPattern('Subtotal', currency))
      .filter({ visible: true });
  }

  discountLabel(currency: SupportedCurrency = 'EUR'): Locator {
    return this.bookingSummarySection
      .getByText(this.summaryLabelPattern('Discount', currency))
      .filter({ visible: true });
  }

  summaryRow(label: SummaryAmountLabel, currency: SupportedCurrency = 'EUR'): Locator {
    const labelPattern = this.summaryLabelPattern(label, currency);
    return this.bookingSummarySection
      .locator('div')
      .filter({ has: this.page.getByText(labelPattern) })
      .filter({ has: this.page.getByText(SUMMARY_AMOUNT_PATTERN) })
      .filter({ visible: true })
      .last();
  }

  summaryAmount(label: SummaryAmountLabel, currency: SupportedCurrency = 'EUR'): Locator {
    return this.summaryRow(label, currency).getByText(SUMMARY_AMOUNT_PATTERN).last();
  }

  async getSummaryAmountText(
    label: SummaryAmountLabel,
    currency: SupportedCurrency = 'EUR',
  ): Promise<string> {
    const amountLocator = this.summaryAmount(label, currency);
    await expect(amountLocator).toBeVisible();
    return (await amountLocator.innerText()).trim();
  }

  async getSummaryAmount(
    label: SummaryAmountLabel,
    currency: SupportedCurrency = 'EUR',
  ): Promise<number> {
    const amountText = await this.getSummaryAmountText(label, currency);
    return parsePrice(amountText);
  }
}
