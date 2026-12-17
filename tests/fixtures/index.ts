import { test as base } from '@playwright/test';
import { ExperienceDetailPage } from '../pages/ExperienceDetailPage';
import { BookingDetailPage } from '../pages/bookingDetailPage';

export type Fixtures = {
  experienceDetailPage: ExperienceDetailPage;
  bookingDetailPage: BookingDetailPage;
};

export const test = base.extend<Fixtures>({
  experienceDetailPage: async ({ page }, use) => {
    await use(new ExperienceDetailPage(page));
  },
  bookingDetailPage: async ({ page }, use) => {
    await use(new BookingDetailPage(page));
  },
});

export { expect } from '@playwright/test';
