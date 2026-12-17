# playwright-ui-test-byfood

End-to-end UI test suite for **byFood** experience detail and checkout flows, built with **TypeScript** and **Playwright Test**.

## Prerequisites

- Node.js (v18+)
- Install dependencies and Playwright browsers:

```bash
npm install
npx playwright install
```

## How to Run Tests

### 1. Run Against the Local Mock Server (Recommended for Local Runs)

The project includes a local zero-dependency mock replica server (`mock-server/server.mjs`) so you can run the full end-to-end suite locally without hitting Cloudflare bot protection. Playwright automatically starts and stops the mock server when `USE_MOCK_SERVER=1` is set.

```bash
# Run all tests across Chromium, Firefox, and WebKit
npm run test:mock

# Run all tests on Chromium only (faster local feedback)
npm run test:mock:chromium

# Run a specific spec file against the mock server
USE_MOCK_SERVER=1 PLAYWRIGHT_HTML_OPEN=never npx playwright test tests/bookingDetail.spec.ts --project=chromium
```

> By default, the mock server runs on `http://127.0.0.1:4173`. Set `MOCK_SERVER_PORT` to use a different port, or run `npm run mock:server` to start it manually.

### 2. Run Against the Real Staging Server (`https://test.byfood.com`)

> **Important:** Before running tests against the real server (`https://test.byfood.com`), **make sure the test runner IP is whitelisted in Cloudflare first** (for example, via a Cloudflare WAF Skip rule). Without IP whitelisting or team-issued staging allowlist headers, Cloudflare Bot Management will block page loads and background `/api/...` requests with `403` security verification challenges.

```bash
# Run all tests across Chromium, Firefox, and WebKit
npm test

# Run on Chromium only
PLAYWRIGHT_HTML_OPEN=never npx playwright test --project=chromium

# Run a specific spec file
PLAYWRIGHT_HTML_OPEN=never npx playwright test tests/detailProduct.spec.ts --project=chromium
```

Optional environment variables supported in `playwright.config.ts`:
- `BASE_URL` — Override the target base URL (defaults to `https://test.byfood.com`).
- `CF_ACCESS_CLIENT_ID` & `CF_ACCESS_CLIENT_SECRET` — Cloudflare Access service token headers, if provided by DevOps.
- `CF_WAF_BYPASS_HEADER_NAME` & `CF_WAF_BYPASS_HEADER_VALUE` — Custom team-issued staging WAF allowlist header, if provided by DevOps.

### View Test Reports

```bash
npx playwright show-report
```

## Short Test Notes

### 1. Selected Test Scenarios
- **Select Guest:** Important data for determining the price for each guest, as each guest type has a different price.
- **Select Date & Time Slot:** Besides the number of guests, the date and time slot are also important details when making a booking, allowing the product provider to prepare before the guests arrive.
- **Add to Cart:** Users can add the product to their cart.
- **Contact Information:** Confirms who should be contacted after a successful booking, such as sending reminders not to be late or other relevant information.
- **Promo Code:** One of the most important features, as it affects the final price the user will pay.

### 2. Automated Features
I automated all of the scenarios above, except for the payment method.

### 3. Bugs Found
- **Promo Code:** For example, when the guests are 1 adult, 1 child, and 1 infant with a total of 185,000 Yen and the user enters a promo code, the discount applied is 1,000 Yen—whereas it should be 500 Yen since the product total is 185,000 Yen.

### 4. Assumptions
- **Price Discrepancy:** There is a difference between the price shown when clicking **"Book Now"** and the price displayed at the top. Both should display the same price. If there are additional fee details, they should also be clearly explained, as this can be confusing for users. Therefore, I used the total price displayed in the time slot section.
- **Reset Button:** When clicking the **Reset** button, the value returns to its default value of 2 (`Adult = 2`).

### 5. Additions with Extra Time
If I had extra time, I would add payment method verification and ensure that the data selected on the detail page matches the information shown on both the booking and payment method pages.

### Additional Notes
- The group size section should display the minimum number of guests accepted.
- To prevent users from selecting 1 guest, the restriction should be handled directly in the guest selection dropdown rather than requiring the user to click the **"Book Now"** button first.
- I decided to use a mock server to do the test because Cloudflare's detection always blocks the test. The IP whitelist is not really helping with my situation because I just realized that my WiFi is using a dynamic IP, and I have to use a paid VPN to get a static IP.
