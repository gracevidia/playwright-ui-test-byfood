import type { GuestCombinationCase } from './experienceDetail.data';

export type GenderOption = 'Male' | 'Female' | 'Nonbinary' | 'Prefer not say';

export type ContactFieldKey = 'fullName' | 'email' | 'gender' | 'phoneNumber';

export type DietaryChoice = 'Yes' | 'No';

export interface ContactDetails {
  fullName?: string;
  email?: string;
  gender?: GenderOption;
  phoneCountry?: string;
  phoneNumber?: string;
}

export interface BookingContactCase extends ContactDetails {
  name: string;
  isValid: boolean;
  /** Required/validated field(s) expected to highlight red when `isValid` is false. */
  expectedErrorFields?: ContactFieldKey[];
  /** Whether inline "This field is required" errors are expected. */
  expectRequiredErrors?: boolean;
}

export interface DietaryRestrictionCase {
  name: string;
  choice?: DietaryChoice;
  canContinue: boolean;
}

export interface BookingSummaryGuestCase extends GuestCombinationCase {
  /** When true, verifies the default guest button label without re-selecting guests. */
  isDefault?: boolean;
}

export interface PaymentMethodPromoCase {
  name: string;
  applyPromo: boolean;
}

export const VALID_CONTACT: ContactDetails = {
  fullName: 'John Doe',
  email: 'john.doe@example.com',
  gender: 'Male',
  phoneCountry: 'Japan',
  phoneNumber: '9012345678',
};

export const PROMO_VOUCHER = {
  code: 'VOUCHER-CODE-TEST',
  invalidCodeMessage: 'This coupon code is not available',
  discountJpy: 500,
  minSpendJpy: 2000,
  currency: 'EUR',
  // byFood applies ~2–3% FX conversion markup when converting JPY to EUR
  fxMarkupTolerance: 0.03,
  roundingTolerance: 0.05,
} as const;

export const BOOKING_SUMMARY_GUEST_CASES: BookingSummaryGuestCase[] = [
  { name: '2 Adults', adults: 2, children: 0, infants: 0, isDefault: true },
  { name: '2 Adults + 1 Child', adults: 2, children: 1, infants: 0 },
  { name: '2 Adults + 1 Infant', adults: 2, children: 0, infants: 1 },
  { name: '2 Adults + 1 Child + 1 Infant', adults: 2, children: 1, infants: 1 },
];

export const DIETARY_RESTRICTION_CASES: DietaryRestrictionCase[] = [
  { name: 'selecting No', choice: 'No', canContinue: true },
  { name: 'leaving dietary restrictions unselected', canContinue: true },
  { name: 'selecting Yes without choosing a restriction', choice: 'Yes', canContinue: false },
];

export const PAYMENT_METHOD_PROMO_CASES: PaymentMethodPromoCase[] = [
  { name: 'with applied promo code', applyPromo: true },
  { name: 'without promo code', applyPromo: false },
];

export const VALID_CODE_PROMO = [
  PROMO_VOUCHER.code,
  PROMO_VOUCHER.code.toLowerCase(),
  'VOUCHER-code-TEST',
] as const;

export const INVALID_CODE_PROMO = ['VOUCHER-CODE-TES', 'VOUCHERCODETEST'] as const;

export const BOOKING_CONTACT_CASES: BookingContactCase[] = [
  {
    name: 'Empty required fields',
    isValid: false,
    expectedErrorFields: ['fullName', 'email', 'gender', 'phoneNumber'],
    expectRequiredErrors: true,
  },
  {
    name: 'Valid Japan contact (Male)',
    ...VALID_CONTACT,
    isValid: true,
  },
  {
    name: 'Valid Indonesia contact (Female)',
    fullName: 'Jane Smith',
    email: 'jane.smith@example.com',
    gender: 'Female',
    phoneCountry: 'Indonesia',
    phoneNumber: '81234567890',
    isValid: true,
  },
  {
    name: 'Invalid email',
    fullName: 'Jane Smith',
    email: 'jane.smithexample.com',
    gender: 'Female',
    phoneCountry: 'Indonesia',
    phoneNumber: '81234567890',
    isValid: false,
    expectedErrorFields: ['email'],
  },
  {
    name: 'Invalid phone number',
    fullName: 'Jane Smith',
    email: 'jane.smith@example.com',
    gender: 'Female',
    phoneCountry: 'Indonesia',
    phoneNumber: 'testing phone number',
    isValid: false,
    expectedErrorFields: ['phoneNumber'],
  },
];
