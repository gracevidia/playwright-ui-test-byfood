import { expect, type Locator } from '@playwright/test';

/**
 * byFood uses two red error border shades on required fields:
 * - `rgb(255, 0, 11)` on text/select inputs (e.g., Full name, Email, Gender)
 * - `rgb(255, 77, 85)` on composite field wrappers (e.g., Phone number container)
 */
export const REQUIRED_ERROR_BORDER_COLORS = /^rgb\((255, 0, 11|255, 77, 85)\)$/;

export interface RequiredFieldTarget {
  name: string;
  locator: Locator;
}

export interface RedBorderOptions {
  soft?: boolean;
}

/**
 * Assert that a single required form field displays a visible red validation border.
 * Uses longhand `border-top-style` / `border-top-color` for cross-browser consistency.
 */
export async function expectRedBorder(
  locator: Locator,
  fieldName?: string,
  { soft = true }: RedBorderOptions = {},
) {
  const assert = soft ? expect.soft : expect;
  const styleMessage = fieldName ? `${fieldName} should render a visible border` : undefined;
  const colorMessage = fieldName ? `${fieldName} should display a red error border` : undefined;

  await assert(locator, styleMessage).not.toHaveCSS('border-top-style', 'none');
  await assert(locator, colorMessage).toHaveCSS('border-top-color', REQUIRED_ERROR_BORDER_COLORS);
}

/**
 * Assert that all provided required form fields display a red validation border.
 * Uses soft assertions so every failing field is reported together.
 */
export async function expectRedBorders(fields: RequiredFieldTarget[]) {
  expect(fields.length, 'Expected at least one required field to verify').toBeGreaterThan(0);

  for (const { name, locator } of fields) {
    await expectRedBorder(locator, name, { soft: true });
  }
}
