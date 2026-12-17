export interface GuestCounts {
  adults: number;
  children?: number;
  infants?: number;
}

export interface GuestCombinationCase extends Required<GuestCounts> {
  name: string;
}

export type GuestWarningKey = 'minGuest' | 'adultRequired' | 'numberGuest';

export interface InvalidGuestBookingCase extends Required<GuestCounts> {
  name: string;
  warning: GuestWarningKey;
  /** Use `'selectOption'` for 0 guests (no time slots rendered) and `'bookNow'` for >= 1 invalid guest. */
  trigger: 'selectOption' | 'bookNow';
}

export const EXPERIENCE_DATA = {
  /** Relative path resolved against `use.baseURL` in playwright.config.ts */
  url: '/experiences/the-ultimate-osaka-night-tour-254',
  title: 'The Ultimate Osaka Night Tour',
  defaultAdults: 2,
  minGuests: 2,
  maxGuests: 4,
  defaultFutureDaysAhead: 2,
  /**
   * Tolerance for rounding differences when summing displayed converted unit prices.
   * Note: byFood converts JPY to other currencies with a ~2–3% FX markup and rounds on the combined total.
   */
  priceRoundingTolerance: 0.05,
} as const;

export const MAX_GUEST_CASES: GuestCombinationCase[] = [
  { name: '4 Adults', adults: 4, children: 0, infants: 0 },
  { name: '2 Adults + 2 Children', adults: 2, children: 2, infants: 0 },
  { name: '2 Adults + 2 Infants', adults: 2, children: 0, infants: 2 },
  { name: '2 Adults + 1 Child + 1 Infant', adults: 2, children: 1, infants: 1 },
  { name: '1 Adult + 2 Children + 1 Infant', adults: 1, children: 2, infants: 1 },
  { name: '1 Adult + 1 Child + 2 Infants', adults: 1, children: 1, infants: 2 },
];

/**
 * Valid guest combinations within the bookable range (min 2, max 4 guests) for total price verification.
 */
export const PRICE_GUEST_CASES: GuestCombinationCase[] = [
  { name: '2 Adults', adults: 2, children: 0, infants: 0 },
  { name: '1 Adult + 1 Child', adults: 1, children: 1, infants: 0 },
  { name: '1 Adult + 1 Infant', adults: 1, children: 0, infants: 1 },
  { name: '2 Adults + 1 Child', adults: 2, children: 1, infants: 0 },
  { name: '1 Adult + 1 Child + 1 Infant', adults: 1, children: 1, infants: 1 },
  { name: '4 Adults', adults: 4, children: 0, infants: 0 },
  { name: '2 Adults + 2 Children', adults: 2, children: 2, infants: 0 },
  { name: '2 Adults + 1 Child + 1 Infant', adults: 2, children: 1, infants: 1 },
];

/**
 * Invalid guest selections that must display a booking warning and prevent checkout navigation.
 */
export const INVALID_GUEST_BOOKING_CASES: InvalidGuestBookingCase[] = [
  {
    name: '0 guests',
    adults: 0,
    children: 0,
    infants: 0,
    warning: 'numberGuest',
    trigger: 'selectOption',
  },
  {
    name: '1 Adult (below minimum limit of 2)',
    adults: 1,
    children: 0,
    infants: 0,
    warning: 'minGuest',
    trigger: 'bookNow',
  },
  {
    name: '2 Children only',
    adults: 0,
    children: 2,
    infants: 0,
    warning: 'adultRequired',
    trigger: 'bookNow',
  },
  {
    name: '2 Infants only',
    adults: 0,
    children: 0,
    infants: 2,
    warning: 'adultRequired',
    trigger: 'bookNow',
  },
  {
    name: '1 Child + 1 Infant only',
    adults: 0,
    children: 1,
    infants: 1,
    warning: 'adultRequired',
    trigger: 'bookNow',
  },
];
