# AGENTS.md

Instructions for AI coding agents working in `playwright-ui-test-byfood`.

This project is an end-to-end UI test suite built with **TypeScript** and **Playwright Test** (`@playwright/test` ^1.66.0). All guidelines below follow the official [Playwright Documentation & Guides](https://playwright.dev/docs/intro) and [Conventional Commits (qoomon)](https://gist.github.com/qoomon/5dfcdf8eec66a051ecd85625518cfd13).

---

## 1. Project Overview & Structure

- `playwright.config.ts` — Playwright Test configuration:
  - `testDir: './tests'`, `timeout: 60_000`
  - `fullyParallel: true`
  - `forbidOnly: !!process.env.CI`
  - `retries: process.env.CI ? 2 : 0`
  - `workers: process.env.CI ? 1 : undefined`
  - `reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'html'`
  - `use.baseURL: process.env.BASE_URL ?? (useMockServer ? 'http://127.0.0.1:<MOCK_SERVER_PORT>' : 'https://test.byfood.com')`
  - Optional local mock-replica mode via `USE_MOCK_SERVER=1` (or `true`) and `MOCK_SERVER_PORT` (default `4173`), which automatically starts `webServer` (`node mock-server/server.mjs`, health check `/healthz`) for Cloudflare-free local verification
  - `use.locale: 'en-US'`, `use.timezoneId: 'Asia/Tokyo'`
  - Optional env-driven `use.extraHTTPHeaders` (`CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET` or `CF_WAF_BYPASS_HEADER_NAME` / `CF_WAF_BYPASS_HEADER_VALUE`) for team-issued staging WAF allowlist headers
  - `use.trace: process.env.CI ? 'on-first-retry' : 'retain-on-failure'`
  - Browser projects: `chromium` (`Desktop Chrome`), `firefox` (`Desktop Firefox`), `webkit` (`Desktop Safari`)
- `tests/` — Test specs (`*.spec.ts`) and shared POM architecture:
  - `tests/data/experienceDetail.data.ts` — Shared test data (`EXPERIENCE_DATA`, `MAX_GUEST_CASES`, `PRICE_GUEST_CASES`, `INVALID_GUEST_BOOKING_CASES`) separated from test specs.
  - `tests/data/booking.data.ts` — Shared `/checkout` contact information, dietary restriction, booking summary, payment-method promo, and voucher datasets (`VALID_CONTACT`, `BOOKING_CONTACT_CASES`, `DIETARY_RESTRICTION_CASES`, `BOOKING_SUMMARY_GUEST_CASES`, `PAYMENT_METHOD_PROMO_CASES`, `PROMO_VOUCHER`, `VALID_CODE_PROMO`, `INVALID_CODE_PROMO`).
  - `tests/pages/ExperienceDetailPage.ts` — Page Object Model for byFood experience detail pages (currency switcher `selectCurrency()`, calendar with month-header resolution & `selectFirstAvailableDate()`, guest picker with `categoryCount()` & `getGuestWarning()`, time slots with `selectDateWithAvailableTimeSlots()` fail-fast API validation & `minSlots` support, `selectFirstTimeSlot()` returning the selected slot label, booking actions, and pricing locators).
  - `tests/pages/bookingDetailPage.ts` — Page Object Model for the `/checkout` booking details & payment method flow (`bookingDetailsHeading`, `requiredContactFields`, `requiredFieldErrors`, `getContactFieldTarget()`, `fillContactInformation()`, `selectGender()`, `selectPhoneCountry()`, `selectDietaryRestriction()`, `bookingSummarySection`, `summaryDate`, `summaryTime`, `summaryGuestRows`, `summaryGuestRow()`, `applyPromoCode()`, `removePromoCode()`, `promoErrorMessage`, `appliedPromoBadge()`, `subtotalLabel()`, `discountLabel()`, `summaryRow()`, `summaryAmount()`, `getSummaryAmountText()`, `getSummaryAmount()`, `continue()`).
  - `tests/fixtures/index.ts` — Custom Playwright `test` fixture injecting `experienceDetailPage` and `bookingDetailPage` (import `{ test, expect }` from `./fixtures` in specs using POMs).
  - `tests/utils/dateHelper.ts` — JST (`Asia/Tokyo`) calendar date helpers (`getTodayDate`, `getFutureDate`, `buildSummaryDatePattern`, returning `year`, `month`, `day`, `monthIndex`, `label`, `monthYear`, `summaryDate`).
  - `tests/utils/priceHelper.ts` — Validated currency parsing, display-format regexes, breakdown summation, and voucher discount helpers (`parsePrice`, `getCurrencyFormatPattern`, `calculateBreakdownTotal`, `calculateExpectedVoucherTotal`).
  - `tests/utils/validationHelper.ts` — Reusable required-field red border assertions (`expectRedBorder`, `expectRedBorders`).
- `mock-server/server.mjs` — Zero-dependency Node.js local replica of byFood Experience Detail (`/experiences/the-ultimate-osaka-night-tour-254`), Checkout (`/checkout?booking=<uuid>`, Step 1 Booking Details + Step 2 Payment Method), static SVGs, and `/api/...` endpoints (using per-context currency cookie `selectedCurrencyId`, `localStorage` cart badge, UUID-isolated bookings, and stateless coupon validation so `fullyParallel: true` stays isolated).
- `playwright/.auth/` — Gitignored directory for reusable authentication `storageState` files.
- `.github/workflows/playwright.yml` — CI workflow (`npm ci`, `npx playwright install --with-deps`, `npx playwright test`, uploads `playwright-report/`).
- `tsconfig.json` — TypeScript compiler configuration (`types: ["node"]`, `lib: ["ES2022", "DOM", "DOM.Iterable"]`, `strict: true`, `noEmit: true`) for IDE and `tsc` type-checking across `playwright.config.ts` and `tests/**/*.ts`.
- `package.json` — CommonJS TypeScript setup (`@playwright/test`, `@types/node`) with scripts `mock:server`, `test`, `test:mock`, `test:mock:chromium`, and `typecheck`.
- `README.md` — Setup and run instructions for both the local mock server and the real staging server (including Cloudflare runner IP whitelisting prerequisite), plus test scenarios, automated features, bugs found, assumptions, and notes.

---

## 2. Commands (Running, Debugging & Tracing)

> **Non-interactive / Agent rule:** Prefix test runs with `PLAYWRIGHT_HTML_OPEN=never` so Playwright does not hang trying to start the local HTML report viewer after failures.

```bash
# Run the full test suite (headless across all configured projects)
PLAYWRIGHT_HTML_OPEN=never npx playwright test

# Run the full test suite against the local byFood mock replica server (no Cloudflare)
npm run test:mock
npm run test:mock:chromium
USE_MOCK_SERVER=1 PLAYWRIGHT_HTML_OPEN=never npx playwright test tests/bookingDetail.spec.ts --project=chromium

# Run a single test file or line
PLAYWRIGHT_HTML_OPEN=never npx playwright test tests/example.spec.ts
PLAYWRIGHT_HTML_OPEN=never npx playwright test tests/example.spec.ts:10

# Filter tests by title or tag
PLAYWRIGHT_HTML_OPEN=never npx playwright test -g "search"
PLAYWRIGHT_HTML_OPEN=never npx playwright test --grep @smoke

# Run on a single browser project (faster local feedback)
PLAYWRIGHT_HTML_OPEN=never npx playwright test --project=chromium

# Run headed, in UI Mode, or with Playwright Inspector (interactive local use)
npx playwright test --headed
npx playwright test --ui
npx playwright test --debug

# Agent-friendly CLI debugging & browser automation (Playwright 1.66+)
PLAYWRIGHT_HTML_OPEN=never npx playwright test tests/example.spec.ts --debug=cli
npx playwright cli --help

# Generate tests / pick resilient locators interactively
npx playwright codegen <url>

# Inspect HTML report or trace archives
npx playwright show-report
npx playwright show-trace test-results/<test-dir>/trace.zip
npx playwright trace open test-results/<test-dir>/trace.zip
npx playwright trace actions --errors-only
```

---

## 3. Playwright Testing Philosophy & Best Practices

Follow the [Playwright Best Practices](https://playwright.dev/docs/best-practices) and official [Playwright Guides](https://playwright.dev/docs/intro) strictly:

### Core Principles
1. **Test user-visible behavior:** Verify what real users see and interact with—not internal implementation details (CSS class names, component internals, private state, or DOM nesting).
2. **Keep every test completely isolated:** Each test runs in its own `BrowserContext` (fresh cookies, localStorage, sessionStorage). Never rely on execution order or state mutated by another test. Because `fullyParallel: true` is enabled, every test must be safe to run concurrently and independently.
3. **Avoid testing third-party dependencies:** Only test functionality under your control. Intercept and mock external services, analytics, or unstable third-party endpoints via `page.route()`.
4. **Control test data:** Use deterministic test data (created via API setup when possible) rather than brittle shared production state. Never hardcode secrets or credentials in source files—use environment variables (e.g., via `.env` and `dotenv`, keeping `.env` gitignored).
5. **Always `await` async Playwright calls:** Never leave floating promises on actions, navigations, or assertions.

### Locators (`docs/locators`)
Prioritize resilient, user-facing built-in locators in this order:
1. `page.getByRole()` — **default choice** for interactive and semantic elements (`button`, `link`, `heading`, `textbox`, `checkbox`, `combobox`, `listitem`, `dialog`, `alert`, etc.) with an accessible `name`.
2. `page.getByLabel()` — form inputs associated with a `<label>`.
3. `page.getByPlaceholder()` — inputs without an accessible label.
4. `page.getByText()` — non-interactive text elements.
5. `page.getByAltText()` — images and elements with `alt` text.
6. `page.getByTitle()` — elements with a `title` attribute.
7. `page.getByTestId()` — fallback when no user-facing locator is practical.

Locator rules:
- **Avoid brittle CSS/XPath selectors** (e.g., `.btn-primary`, `div > span:nth-child(2)`, `//div[@class=...]`).
- **Chain and filter locators** to scope to a specific container or item:
  ```ts
  const card = page.getByRole('listitem').filter({ hasText: 'Ramen Tour' });
  await card.getByRole('button', { name: 'Book now' }).click();
  ```
- **Respect strict mode:** Locators must resolve to a single target for actions. Narrow down via chaining/filtering rather than blindly using `.first()` unless testing ordered lists explicitly.
- **Use regular expressions** for dynamic or partially variable accessible names and text (e.g., `/\d+ results/i`).

### Actions & Auto-Waiting (`docs/writing-tests`, `docs/actionability`)
- Rely on Playwright's automatic actionability checks (`click`, `fill`, `check`, `uncheck`, `selectOption`, `press`, `hover`).
- **Never** add arbitrary sleeps (`await page.waitForTimeout(...)`).
- **Never** wait for `networkidle` (`waitForLoadState('networkidle')` is discouraged and flaky) — wait for a specific visible UI state or response instead.
- **Never** use deprecated/legacy handle APIs (`page.$`, `page.$$`, `page.click(selector)`, `ElementHandle`) when locators apply.

### Assertions (`docs/test-assertions`, `docs/aria-snapshots`, `docs/test-snapshots`)
- **Always use web-first, auto-retrying assertions** (`await expect(locator)...` and `await expect(page)...`):
  - `toBeVisible()` / `toBeHidden()`
  - `toHaveText()` / `toContainText()`
  - `toHaveValue()` / `toBeEmpty()`
  - `toBeChecked()` / `toBeEnabled()` / `toBeDisabled()`
  - `toHaveCount()` / `toHaveAttribute()` / `toHaveAccessibleName()`
  - `expect(page).toHaveURL()` / `expect(page).toHaveTitle()`
- **Do not** evaluate DOM state eagerly into booleans/strings and assert synchronously (avoid `expect(await locator.isVisible()).toBe(true)`).
- Use `expect.poll()` or `expect(...).toPass()` when retrying custom async checks.
- Use `expect.soft()` when verifying multiple independent fields in a single flow so all failures surface together.
- Use `toMatchAriaSnapshot()` for structural accessibility tree verification over fragile HTML/DOM snapshots.
- Add a custom message (`await expect(locator, 'Cart badge should reflect added item').toHaveText('1')`) when the intent is not self-evident.

### Architecture: Fixtures, Page Object Models & Organization (`docs/test-fixtures`, `docs/pom`, `docs/annotations`)
- **Fixtures (`test.extend()`):** Prefer custom Playwright fixtures over complex `beforeEach`/`afterEach` hooks for reusable setup (authenticated contexts, page objects, API clients, seeded data) because fixtures are lazy, composable, and guarantee teardown.
- **Page Object Models (POM):** When multiple specs share flows or locators on the same pages, encapsulate page locators and user-level actions in POM classes (e.g., `tests/pages/<Name>Page.ts`). Keep test intent and assertions clear in the `*.spec.ts` files.
- **Grouping & Steps:** Use `test.describe()` to group related scenarios and `test.step()` to label multi-phase flows in traces and reports.
- **Test & Suite Naming (MANDATORY):** Every `test()`, `test.describe()`, and `test.step()` title MUST start with an uppercase letter (sentence case), use clean grammar, and describe user-visible behavior (e.g., `test('User cannot select past dates', ...)`, `test.describe('Promo code functionality', ...)`).
- **Annotations & Tags:**
  - Tag suites or tests (e.g., `{ tag: '@smoke' }`) for selective execution.
  - Use `test.fixme()` (with an explanatory comment / issue link) only for confirmed application bugs—never silently skip or comment out failing tests.
  - **Never commit `test.only()`** (blocked on CI by `forbidOnly: !!process.env.CI`).
- **Parameterization (`docs/test-parameterize`):** Use data-driven loops over well-named cases rather than copy-pasting identical tests.

### Authentication, Network Mocking, API & Specialized Guides
- **Authentication (`docs/auth`):** Perform login once in a setup project (`*.setup.ts`) with project `dependencies`, save state via `page.context().storageState({ path: 'playwright/.auth/user.json' })`, and reuse it across dependent test projects instead of logging in via UI in every test.
- **Mocking & Network (`docs/mock`, `docs/network`):** Use `page.route()` to stub third-party requests, simulate API errors/edge cases, or replay HAR files (`page.routeFromHAR()`).
- **API Testing (`docs/api-testing`):** Use Playwright's `request` fixture (`APIRequestContext`) to validate backend endpoints or seed/clean up test data directly.
- **Accessibility (`docs/accessibility-testing`):** Write accessible locators (`getByRole`) and ARIA snapshots by default; integrate `@axe-core/playwright` for automated WCAG audits when requested.
- **Dialogs, Frames, Downloads, Clock & Emulation:** Use Playwright's native APIs (`page.on('dialog')`, `page.frameLocator()`, `page.waitForEvent('download')`, `page.clock`, and `devices[...]` / `use` options in `playwright.config.ts`).
- **Configuration (`docs/test-configuration`):** Prefer setting `baseURL` in `playwright.config.ts` so tests can use relative URLs (`await page.goto('/tours')`), and configure `webServer` when testing a locally started app.

### Debugging & Verification Workflow
- After adding or modifying tests, run the affected spec(s) (at minimum on `chromium`, and across all projects when config/cross-browser behavior changes) using `PLAYWRIGHT_HTML_OPEN=never npx playwright test ...`.
- When diagnosing failures, inspect traces (`npx playwright trace open <trace.zip>` or `npx playwright show-trace`), console errors, and failed network requests rather than guessing or adding timeouts.
- For Playwright Test Agents workflows (`docs/test-agents`), you can initialize planner/generator/healer workflows via `npx playwright init-agents`.

---

## 4. Keeping `AGENTS.md` Up to Date (MANDATORY)

Treat `AGENTS.md` as a **living document**. Whenever new findings emerge during test authoring, debugging, test runs, or codebase changes, update this file in the same task so future work benefits from what was learned.

### Always update `AGENTS.md` when you discover or change:
- **Project setup & commands:** New `npm` scripts, `baseURL` or environment variables, Playwright projects/viewports, CI workflow steps, or folder conventions (`tests/pages/`, `tests/fixtures/`, `specs/`, etc.).
- **Application & test patterns:** Reusable authentication flows, test-data seeding strategies, mocked endpoints, shared fixtures, or site-specific locator conventions (e.g., custom `data-testid` attributes, localization/currency toggles, modals/cookie banners).
- **Debugging & test-run findings:** Root causes of test failures, browser-specific differences (`chromium` vs `firefox` vs `webkit`), timing quirks, or flaky test resolutions.
- **Known gotchas:** Any non-obvious bug, environment issue, selector pitfall, or workaround that cost time to diagnose — **always add it to Section 5 (`Known Gotchas`)** so we never investigate the same issue twice.

### Update Rules
- Keep entries concise, factual, and verified against actual test runs or files.
- Remove or revise outdated notes when the underlying code, config, or application behavior changes.

---

## 5. Known Gotchas

Log every recurring, non-obvious, or hard-to-diagnose issue discovered during development and test execution below using this format:

```markdown
### <Short descriptive title>
- **Symptom:** What failed or behaved unexpectedly.
- **Cause:** Why it happens.
- **Fix / Workaround:** Exact rule or action to prevent/resolve it.
```

### HTML report viewer hangs non-interactive test runs
- **Symptom:** Running `npx playwright test` fails and never exits in agent/non-interactive terminals.
- **Cause:** `playwright.config.ts` uses `reporter: 'html'`, which opens a local HTTP server automatically on failure.
- **Fix / Workaround:** Always prefix non-interactive runs with `PLAYWRIGHT_HTML_OPEN=never` (e.g., `PLAYWRIGHT_HTML_OPEN=never npx playwright test`).

### Parallelism differs between local runs and CI
- **Symptom:** Order-dependent or shared-state tests pass on CI (`workers: 1`) but fail intermittently locally (or vice versa).
- **Cause:** `playwright.config.ts` enables `fullyParallel: true` with `workers: process.env.CI ? 1 : undefined`.
- **Fix / Workaround:** Keep every test fully isolated with independent data and never rely on test execution order. Verify new specs with parallel workers enabled locally.

### `test.only()` works locally but breaks CI
- **Symptom:** A focused test passes locally and fails immediately in GitHub Actions.
- **Cause:** `forbidOnly: !!process.env.CI` is enabled in `playwright.config.ts`.
- **Fix / Workaround:** Remove all `test.only()` / `test.describe.only()` calls before committing; use CLI filters (`-g` or file/line paths) instead.

### byFood calendar renders two months and overflow days in the same grid
- **Symptom:** `page.getByRole('cell', { name: '14' })` triggers a strict mode violation matching two cells (current and next month); within a single month table, edge day numbers (e.g., `1`, `2`, `29`, `30`) also appear twice due to adjacent-month overflow cells.
- **Cause:** The experience date picker renders two side-by-side `<table>` elements (active month and next month), and each month's `<tbody>` starts on Sunday (`Su`) of week 1 and ends on Saturday (`Sa`) of the final week.
- **Fix / Workaround:** Scope to the active month table (`page.getByRole('table').first()`) and match exact day numbers via `activeMonth.getByRole('cell', { name: String(day), exact: true })`, using `.last()` for `day >= 23` (skipping leading previous-month overflow) and `.first()` otherwise (skipping trailing next-month overflow).

### byFood calendar disabled dates lack `disabled` and `aria-disabled` attributes
- **Symptom:** `await expect(dayCell).toBeDisabled()` always fails on past/unavailable calendar dates on `test.byfood.com`.
- **Cause:** Dates are rendered as plain `<td>` elements (`role="cell"`) with no `disabled` or `aria-disabled="true"` attribute; disabled days omit `onClick` and apply `cursor: default`, `opacity: 0.4`, and `text-decoration-line: line-through`.
- **Fix / Workaround:** Assert disabled state with web-first computed CSS checks (`toHaveCSS('cursor', 'default')`, `toHaveCSS('text-decoration-line', 'line-through')`, `toHaveCSS('opacity', '0.4')`) and verify clicking a past date leaves the `Date Add dates` button unselected. Prefer `text-decoration-line` over shorthand `text-decoration` for cross-browser consistency.

### byFood same-day date availability depends on `/api/public/events/...`
- **Symptom:** Today's date cell (`new Date().getDate()`) can render as disabled (`line-through`, `cursor: default`) on experiences that disallow same-day booking or have passed their daily cutoff.
- **Cause:** The calendar disables any day not included in `includeDates` returned by `GET /api/public/events/...`. Once a valid date is selected, the trigger button changes from `Date Add dates` to `Date MMM D` (e.g., `Date Dec 14`).
- **Fix / Workaround:** For tests asserting today is selectable, use an experience with same-day availability or stub `/api/public/events/**` via `page.route()` to include today deterministically.

### Cloudflare challenges on background `/api/public/events/...` XHRs render `"No available time slots"`
- **Symptom:** After selecting a future date, `"Choose from 1 available options"` appears, but the UI shows `"No available time slots"` across Chromium, Firefox, and WebKit, blocking `Add to Cart`, `Book Now`, and all `/checkout` tests. On WebKit, even the initial calendar month request can be blocked, rendering all calendar dates disabled.
- **Cause:** Initial page load (`200`) and (on Chromium/Firefox) the initial calendar month request (`GET /api/public/events/254/<monthTs>/0/false/0/2`, `200`) succeed before Cloudflare's passive JS Detection (`/cdn-cgi/challenge-platform/h/g/jsd/oneshot/...`) completes and sets `cf_clearance`. Immediately afterward, Cloudflare returns HTTP `403` (`cf-mitigated: challenge`, `text/html`) for every subsequent `/api/public/events/254/...` and `/api/hybrit/...` XHR. The frontend catches the error (`Error fetching time slots for option 5`) and falls back to `[]`.
- **Fix / Workaround:** `selectDateWithAvailableTimeSlots()` now inspects the option-level response status and fails fast with an explicit Cloudflare `403` error instead of retrying 7 days. To run live E2E tests against `test.byfood.com`, ask DevOps/Infra for a sanctioned Cloudflare WAF Skip rule (QA/CI IP allowlist, Cloudflare Access service token via `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET`, or a custom staging header via `CF_WAF_BYPASS_HEADER_NAME` / `CF_WAF_BYPASS_HEADER_VALUE` in `playwright.config.ts`), or point `BASE_URL` at an internal/local staging origin not gated by Cloudflare bot challenges.

### Clicking a calendar date fires two `/api/public/events/` XHRs (`optionId=0` and `optionId=<pkgId>`)
- **Symptom:** `waitForResponse((res) => res.url().includes('/api/public/events/'))` resolves prematurely while `"No available time slots"` is still visible, causing false `"No available time slots"` failures even when the backend returns `200 OK`.
- **Cause:** Selecting a date fires both `GET /api/public/events/<expId>/<ts>/<ts>/false/0/<guests>` (summary, `optionId = 0`) and `GET /api/public/events/<expId>/<ts>/<ts>/false/<optionId>/<guests>` (actual time slots, e.g., `optionId = 5`). Because React initializes `isLoading = false` and clears `timeSlots`, resolving on `optionId = 0` checks the DOM before the option's time slots arrive.
- **Fix / Workaround:** Match only the option-level time-slot URL (`/\/api\/public\/events\/\d+\/\d+\/[1-9]\d*\/(?:true|false)\/[1-9]\d*\/\d+/`), wait for `dateButtonWithLabel(date.label)` and `loadingTimeSlotsMessage` hidden, and check rendered slot counts via `waitForTimeSlots()`.

### byFood auto-selects the time slot when a date has only 1 available slot
- **Symptom:** `'Verify Add to Cart and Book Now buttons are disabled when no time slot is selected'` fails intermittently depending on the day of the week (4 of 7 days/week on experience 254 have only 1 time slot).
- **Cause:** The option card runs a `useEffect` that automatically selects the only slot when `slots.length === 1`, immediately enabling `Add to Cart` and `Book Now`.
- **Fix / Workaround:** Pass `{ minSlots: 2 }` to `experienceDetailPage.selectDateWithAvailableTimeSlots(startDaysAhead, maxDaysToTry, { minSlots: 2 })` whenever testing the unselected-slot disabled state.

### byFood guest `Apply` only auto-opens the calendar when guest counts actually changed
- **Symptom:** Opening the guest picker and clicking `Apply` without modifying the default count (`2 Adults`) causes `expect(getMonthTable(0)).toBeVisible()` inside `applyGuests()` to time out.
- **Cause:** In React's `useEffect([showCounter])`, `onGuestChange` (which opens the calendar and refetches month availability) only executes when `{ adult, child, infant }` differs from the values snapshotted when the popup opened.
- **Fix / Workaround:** `ExperienceDetailPage` snapshots guest counts on `openGuestPicker()` and only waits for the calendar to auto-open in `applyGuests()` when counts changed; `openCalendar()` is idempotent so downstream date selection opens the calendar on demand.

### byFood calendar base month shifts after clicking a next-month date
- **Symptom:** Near month-end, retrying consecutive days across a month boundary clicks a date two months ahead instead of the next day.
- **Cause:** Clicking a date in the second calendar table (`monthIndex = 1`) shifts the calendar component's `baseMonth` state to that month, so reopening the calendar renders next month in Table `0` and month `+2` in Table `1`.
- **Fix / Workaround:** Resolve calendar tables dynamically by matching the visible `"MMMM YYYY"` header (`resolveMonthTableIndex(date)`) and clicking the calendar's next/previous chevron when needed, rather than hardcoding `getMonthTable(date.monthIndex)`.

### byFood option-card `Book Now`, `Add to Cart`, and `Select Options` controls are `<div>` elements (not `<button>`), and a hidden floating `<button>Book Now</button>` exists earlier in the DOM
- **Symptom:** `page.getByRole('button', { name: 'Book Now' })` or `page.getByText('Book Now', { exact: true }).first()` targets a hidden floating `<button>Book Now</button>` instead of the option card button; `getByText('Select Option', { exact: true })` (singular) times out because the rendered text is plural `"Select Options"`; and on `<div disabled="">Add to Cart</div>` / `<div disabled="">Book Now</div>`, Playwright's `toBeDisabled()` fails while `toBeEnabled()` falsely passes.
- **Cause:** The option-card controls are rendered as `<div disabled="">` without `aria-disabled="true"` and block clicks via `pointer-events: none` + `opacity: 0.65`. Playwright only honors the native `disabled` attribute on form controls (`<button>`, `<input>`, etc.), so it treats `<div disabled="">` as enabled.
- **Fix / Workaround:** Scope `bookNowButton` and `addToCartButton` inside `optionFooter` (the container with `'All taxes and fees included'` and `'Book Now'`), and match `'Select Options'` (plural) with `.filter({ visible: true })`. To assert the disabled state before selecting a time slot, check `toHaveAttribute('disabled', '')` and `toHaveCSS('pointer-events', 'none')` instead of `toBeDisabled()` / `toBeEnabled()`.

### byFood non-JPY prices include a ~2–3% FX conversion markup and round on the combined total
- **Symptom:** Hardcoding foreign-currency (e.g., USD) unit prices or comparing directly against raw JPY market exchange rates fails, and summing `count * displayedUnitPrice` can differ by `$0.01–$0.02` from the displayed total (e.g., `2 * 445.21 = 890.42` vs `US$890.43`). Also, `"All taxes and fees included"` exists in both the hidden `Price Details` modal and the visible option card footer.
- **Cause:** Pricing is computed in JPY and converted to other currencies with a ~2–3% FX conversion markup and live exchange rates, rounding the combined total rather than summing rounded unit prices. Both total price sections only render after clicking `Apply` (which auto-opens the date picker) and selecting an available date.
- **Fix / Workaround:** Avoid hardcoded foreign-currency prices and generated `.css-*` classes. Anchor top total to `getByText('Total', { exact: true }).locator('..')` and bottom total to the option footer containing both `'All taxes and fees included'` and `'Book Now'`. Compare top and bottom totals for exact equality, and validate arithmetic dynamically from the displayed breakdown lines with a `±0.05` rounding tolerance.

### byFood header mounts duplicate mobile and desktop nodes (cart icon & `"Item added to your cart"` toast)
- **Symptom:** `page.getByText('Item added to your cart').first()` fails with `unexpected value "hidden"` until the toast auto-dismisses, even though the toast is visibly shown on screen.
- **Cause:** `<header id="navigation-header">` renders both a mobile layout container (`display: none` on desktop, first in DOM order) and a desktop layout container (second in DOM order), each containing its own cart icon, cart badge, and auto-dismissing `"Item added to your cart"` toast.
- **Fix / Workaround:** Chain `.filter({ visible: true })` on header locators (`page.getByText('Item added to your cart', { exact: true }).filter({ visible: true })` and `page.getByRole('banner').getByRole('img', { name: 'cart' }).filter({ visible: true })`), and assert the header cart badge increments dynamically (`cartCountBefore + 1`) alongside the transient toast instead of hardcoding `'1'`.

### byFood date trigger label changes after selecting a date (breaks re-opening calendar for next day)
- **Symptom:** Calling `openCalendar()` a second time (e.g., to pick the next day when a date has `"No available time slots"`) times out looking for `Date Add dates`, or reads stale `"No available time slots"` from the previous day before the new date's API request finishes.
- **Cause:** Once a date is chosen, the trigger button's accessible name changes from `Date Add dates` to `Date MMM D` (e.g., `Date Dec 18`). Additionally, clicking a new date fires an async `GET /api/public/events/<expId>/<ts>/<ts>/false/<optionId>/<guests>` request and briefly displays `"Loading time slots..."`.
- **Fix / Workaround:** Match the date trigger with `page.getByRole('button', { name: /^Date\b/ })` (`dateButton`), and use `experienceDetailPage.selectDateWithAvailableTimeSlots(startDaysAhead, maxDaysToTry)` so tests skip disabled calendar dates, wait for the new date's time-slot response and loading state to settle, and automatically retry consecutive next days.

### byFood guest trigger label changes dynamically (e.g., `Guest Add guests` after `Reset`)
- **Symptom:** Calling `setGuests()` after `resetGuests()` times out waiting for `getByRole('button', { name: 'Guest Adult x2' })` or fails clicking disabled `Decrease Adult` when counts are already `0`.
- **Cause:** Clicking `Reset` resets all guest categories to `0` (`Adult: 0, Child: 0, Infant: 0`), closes the guest popup, and changes the trigger button's accessible name to `Guest Add guests`.
- **Fix / Workaround:** Match the guest trigger with `page.getByRole('button', { name: /^Guest\b/ })` (`guestButton`), and have `setGuests()` read each category's live count from `[aria-live="polite"]` next to `Decrease <Category>` before computing decrease/increase clicks.

### byFood checkout contact form labels are `<span>` elements and error borders use two red shades
- **Symptom:** `page.getByLabel('Full Name')` / `Email` / `Gender` / `Phone Number` and `page.getByRole('combobox', { name: 'Select country' })` time out on `/checkout`, and asserting `border-color: rgb(255, 0, 0)` fails.
- **Cause:** Contact form labels are `<span>` elements (not `<label for="...">`), and the country selector's `role="combobox"` does not compute its accessible name from its child `<span>Select country</span>`. On validation failure, `Full name`, `Email`, and `Gender` apply `border: 1px solid rgb(255, 0, 11)` on their `<input>`, while `Phone number` applies `border: 1px solid rgb(255, 77, 85)` on the wrapper `<div>` enclosing the `combobox` and `<input type="tel">`.
- **Fix / Workaround:** Scope text inputs to the enclosing `div` containing the exact label text + `input` (or `getByPlaceholder('Select gender')` for Gender), target `phoneNumberContainer` via `page.locator('div').filter({ has: page.getByRole('combobox') }).filter({ has: page.locator('input[type="tel"]') }).last()`, and assert red borders with `expectRedBorder()` / `expectRedBorders()` from `tests/utils/validationHelper.ts` (matching `border-top-color` against `/^rgb\((255, 0, 11|255, 77, 85)\)$/`).

### byFood checkout `Gender` is `readonly` and `Phone number` stays `disabled` until country is selected
- **Symptom:** Calling `.fill()` on `Gender` fails because the input is not editable; calling `.fill()` on `Phone number` (`<input type="tel">`) times out waiting for it to become enabled; and `getByPlaceholder('Search country...')` times out inside the `"Select country"` dialog.
- **Cause:** `Gender` (`placeholder="Select gender"`) is a `readonly` `<input>` backed by a custom dropdown with plain `<div>` options (`Male`, `Female`, `Nonbinary`, `Prefer not say`). `Phone number` sets `disabled` on `<input type="tel">` until a country code is chosen from the Base UI combobox (`role="combobox"` → opens `role="dialog"` named `"Select country"`). Inside that dialog, the search input's live placeholder is `"Search country…"` (single Unicode ellipsis `U+2026`), not three ASCII dots `"Search country..."`, even though the JS fallback string uses three dots.
- **Fix / Workaround:** Use `bookingDetailPage.fillContactInformation(contactDetails)` (or `selectGender()` / `selectPhoneCountry()`), which clicks `Gender` + option text and locates the search input via `countryDialog.getByPlaceholder('Search country')` (omitting the ellipsis) inside `page.getByRole('dialog', { name: 'Select country' })` before filling `phoneNumber`.

### byFood checkout valid email triggers `/api/auth/emailCheck` overlay on `mousedown`, swallowing the next click
- **Symptom:** After filling a valid email in Contact Information, clicking `Select gender` focuses the input without opening its dropdown (timing out on `Female`/`Male`), while an invalid email case (e.g., `jane.smithexample.com`) opens the Gender dropdown immediately.
- **Cause:** The checkout Email container attaches a click-outside listener that fires on `mousedown` whenever the email passes regex validation (`UsernameValid === true`). It immediately mounts a full-screen loading overlay (`maximize: true`) while calling `POST /api/auth/emailCheck`, intercepting `mouseup`/`click` before `Select gender`'s `div.selectContainer` `onClick` handler runs. Invalid emails skip `emailCheck`, so the overlay never mounts.
- **Fix / Workaround:** In `BookingDetailPage.selectGender()` and `selectPhoneCountry()`, retry opening the dropdown/dialog with `expect(...).toPass()` (`if (!(await target.isVisible())) await trigger.click(); await expect(target).toBeVisible({ timeout: 1_000 });`) so the trigger is clicked again once the transient `emailCheck` overlay unmounts.

### byFood checkout dietary `Yes` / `No` options are plain `<div>` elements (not `<button>`)
- **Symptom:** `page.getByRole('button', { name: 'Yes' })` and `page.getByRole('button', { name: 'No' })` time out on `/checkout`.
- **Cause:** The dietary restriction options under `"Dietary restrictions and allergies"` are rendered as plain `<div>No</div>` and `<div>Yes</div>` elements without `role="button"`.
- **Fix / Workaround:** Scope `getByText('Yes', { exact: true })` / `getByText('No', { exact: true })` to `dietarySection` and use `bookingDetailPage.selectDietaryRestriction('Yes' | 'No')`.

### byFood currency switcher defaults to `USD` on English locale and its modal stays open after selecting a currency
- **Symptom:** Fresh Playwright contexts display `Total (USD)` / `Discount (USD)` instead of `EUR`, and clicking a currency button inside the `"Language and Currency Settings"` dialog leaves the modal covering the page.
- **Cause:** English locale defaults to `USD`, `/checkout` does not mount the main header currency switcher, and `handleCurrencySelect` updates currency state in-place without calling `onClose`.
- **Fix / Workaround:** Switch currency on the experience page via `experienceDetailPage.selectCurrency('JPY' | 'EUR' | 'USD')` (which clicks `"Language and Currency Settings"` → `"Currency"` → target currency → `"Close"` and waits for the dialog to hide) before clicking `Book Now`. For voucher tests, read the base price in `JPY` first, switch to `EUR`, and use `calculateExpectedVoucherTotal()` in `tests/utils/priceHelper.ts` to check minimum spend (`¥2,000`) and converted discount (`¥500` with ~2–3% FX markup).

### `applyPromoCode()` can race with `/api/auth/emailCheck` when `waitForResponse` matches any `/api/` URL
- **Symptom:** Applying a promo code immediately after filling a valid email (e.g., proceeding to Payment Method with a promo code) can resolve `waitForResponse` on `POST /api/auth/emailCheck` before the promo validation response arrives.
- **Cause:** Matching `res.url().includes('/api/')` accepts unrelated checkout API calls such as `/api/auth/emailCheck`.
- **Fix / Workaround:** Scope promo apply/remove waits in `BookingDetailPage` to `/\/api\/.*(?:coupon|promo|voucher)/i` (excluding `OPTIONS`), keeping the Cloudflare `403` fail-fast check intact.

### `locatorA.or(locatorB)` throws a strict-mode violation if a hidden fallback node stays mounted in the DOM
- **Symptom:** `await expect(this.firstTimeSlot.or(this.noTimeSlotsMessage)).toBeVisible()` fails with a strict-mode violation matching 2 elements even when `"No available time slots"` has `display: none`.
- **Cause:** Playwright's `.or()` resolves all matching DOM elements across both branches before evaluating visibility. Real React conditionally unmounts `"No available time slots"` when slots exist.
- **Fix / Workaround:** In the local replica (`mock-server/server.mjs`), conditionally render `"No available time slots"` only when `timeSlots.length === 0` and remove it from the DOM otherwise, matching React's conditional rendering.

---

## 6. Commit Message Recommendations (MANDATORY)

> **ALWAYS include a recommended Git commit message** at the end of your response whenever you create, edit, delete, or propose changes to repository files.

Format every commit message strictly according to **qoomon's Conventional Commits Cheatsheet** ([https://gist.github.com/qoomon/5dfcdf8eec66a051ecd85625518cfd13](https://gist.github.com/qoomon/5dfcdf8eec66a051ecd85625518cfd13)):

### Format

```text
<type>(<optional scope>): <description>

<optional body>

<optional footer>
```

- Append `!` before `:` to indicate a **breaking change**: `<type>(<optional scope>)!: <description>`

### Allowed Commit Types

| Type | Meaning |
| :--- | :--- |
| `feat` | Commits that add, adjust, or remove a feature to/of/from the API or UI |
| `fix` | Commits that fix an API or UI bug (of a preceded `feat` commit) |
| `refactor` | Commits that rewrite or restructure code without changing API or UI behavior |
| `perf` | Special `refactor` commits that improve performance |
| `style` | Commits that address code style (whitespace, formatting, missing semicolons, etc.) without affecting behavior |
| `test` | Commits that add missing tests or correct existing tests |
| `docs` | Commits that exclusively affect documentation |
| `build` | Commits that affect build components (build tools, CI pipeline, dependencies, project version, etc.) |
| `ops` | Commits that affect operational components (infrastructure, deployment, backup, recovery, etc.) |
| `chore` | Miscellaneous commits (e.g., initial commit, modifying `.gitignore`) |

### Rules
- **Scope** *(optional)*: Contextual area of the codebase in parentheses (e.g., `auth`, `search`, `config`, `ci`, `fixtures`, `pom`). **Do not** use issue IDs as scopes.
- **Description** *(mandatory)*:
  - Concise summary in **imperative, present tense** (*"add"*, *"change"*, *"fix"* — never *"added"*, *"changed"*, *"fixes"*). Think: *"This commit will `<description>`"*.
  - Do **not** capitalize the first letter.
  - Do **not** end with a period (`.`).
- **Body** *(optional)*:
  - Explain the motivation for the change and contrast with previous behavior when non-trivial.
  - Write in **imperative, present tense**.
  - Separate from the header with a blank line.
- **Footer** *(optional)*:
  - Use Git trailer format for issue references or metadata (e.g., `Refs: #123`, `Fixes: #123`, `Closes: #123`).
  - Document breaking changes using `BREAKING CHANGE: <description>` when the header alone is not sufficient.
  - Separate from the body/header with a blank line.
- **Special commits**:
  - Initial repository setup: `chore: init` (or `chore: initial commit`).
  - Reverts: reference the reverted commit header (e.g., `revert: <original header>`).

### Examples for This Repository

```text
docs: add AGENTS.md with Playwright and commit message guidelines
```

```text
test(search): add restaurant location and cuisine filter scenarios
```

```text
fix(checkout): use accessible role locator for confirm booking button
```

```text
refactor(pom): extract shared navigation header into page object fixture
```

```text
build(deps): upgrade @playwright/test to 1.66.0
```

```text
build(ci): cache Playwright browsers in GitHub Actions workflow
```

```text
feat(config)!: require BASE_URL environment variable for test execution

Remove fallback localhost URL so CI and local runs fail fast when target
environment is unspecified.

BREAKING CHANGE: Set BASE_URL in .env or environment before running tests.
```
