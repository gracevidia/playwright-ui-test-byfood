import http from 'node:http';
import crypto from 'node:crypto';

const HOST = '127.0.0.1';
const PORT = Number(process.env.MOCK_SERVER_PORT || 4173);

const EXPERIENCE_TITLE = 'The Ultimate Osaka Night Tour';
const OPTION_NAME = 'Ultimate Osaka Night Experience';
const EXPERIENCE_PATH = '/experiences/the-ultimate-osaka-night-tour-254';

const UNIT_PRICES_JPY = Object.freeze({
  adult: 70000,
  child: 62000,
  infant: 53000,
});

const DEFAULT_BOOKING = Object.freeze({
  UUID: '01a2832035b47d9d8f0fcfe506a1251a',
  experienceId: 254,
  title: EXPERIENCE_TITLE,
  optionName: OPTION_NAME,
  date: Object.freeze({ year: 2026, month: 12, day: 19 }),
  timeSlot: '05:00 PM',
  adults: 2,
  children: 0,
  infants: 0,
  totalJpy: 140000,
});

/** In-memory booking store for newly created bookings (default booking is never mutated). */
const bookings = new Map();

const CHEVRON_LEFT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none">
  <circle cx="12" cy="12" r="11" fill="#f3f4f6" stroke="#d1d5db"/>
  <path d="M14 7l-5 5 5 5" stroke="#111827" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const CHEVRON_RIGHT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none">
  <circle cx="12" cy="12" r="11" fill="#f3f4f6" stroke="#d1d5db"/>
  <path d="M10 7l5 5-5 5" stroke="#111827" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const CART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none">
  <path d="M3 4h2l2.4 10.4a1 1 0 0 0 1 .8h9.8a1 1 0 0 0 1-.8L21 7H6" stroke="#111827" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="9.5" cy="19.5" r="1.5" fill="#111827"/>
  <circle cx="17.5" cy="19.5" r="1.5" fill="#111827"/>
</svg>`;

function getTodayJstParts() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(new Date());

  return {
    year: Number(parts.find((p) => p.type === 'year')?.value),
    month: Number(parts.find((p) => p.type === 'month')?.value),
    day: Number(parts.find((p) => p.type === 'day')?.value),
  };
}

function buildMonthAvailabilityEvents(monthTsSeconds) {
  const today = getTodayJstParts();
  const todayKey = today.year * 10000 + today.month * 100 + today.day;

  const baseDate =
    Number.isFinite(monthTsSeconds) && monthTsSeconds > 0
      ? new Date(monthTsSeconds * 1000)
      : new Date(Date.UTC(today.year, today.month - 1, 1));

  const startYear = baseDate.getUTCFullYear();
  const startMonth = baseDate.getUTCMonth();

  const events = [];
  for (let dayOffset = 0; dayOffset < 62; dayOffset++) {
    const current = new Date(Date.UTC(startYear, startMonth, 1 + dayOffset));
    const y = current.getUTCFullYear();
    const m = current.getUTCMonth() + 1;
    const d = current.getUTCDate();
    const key = y * 10000 + m * 100 + d;
    if (key >= todayKey) {
      const isoDate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      events.push({ date: isoDate, available: true });
    }
  }
  return events;
}

function cloneBooking(booking) {
  return {
    ...booking,
    date: { ...booking.date },
  };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendHtml(res, statusCode, html) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(html);
}

function sendSvg(res, svg) {
  res.writeHead(200, {
    'Content-Type': 'image/svg+xml; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  });
  res.end(svg);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return {};
  }
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

const SHARED_CURRENCY_SCRIPT = `
  const CURRENCIES = {
    '1': { id: '1', code: 'JPY', symbol: '¥', rate: 1, decimals: 0 },
    '2': { id: '2', code: 'USD', symbol: 'US$', rate: 0.00636334, decimals: 2 },
    '6': { id: '6', code: 'EUR', symbol: '€', rate: 0.00591529, decimals: 2 },
  };

  function getCookie(name) {
    const parts = document.cookie ? document.cookie.split('; ') : [];
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      if (part.slice(0, idx) === name) {
        return decodeURIComponent(part.slice(idx + 1));
      }
    }
    return null;
  }

  function setCurrencyCookie(currencyId) {
    document.cookie = 'selectedCurrencyId=' + encodeURIComponent(currencyId) + '; path=/; SameSite=Lax';
  }

  function getSelectedCurrency() {
    const id = getCookie('selectedCurrencyId');
    return CURRENCIES[id] || CURRENCIES['2'];
  }

  function roundAmount(value, decimals) {
    const factor = Math.pow(10, decimals);
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function convertJpy(amountJpy, currency) {
    return roundAmount(amountJpy * currency.rate, currency.decimals);
  }

  function formatDisplayAmount(displayAmount, currency, isNegative) {
    const rounded = roundAmount(Math.abs(displayAmount), currency.decimals);
    const formatted = rounded.toLocaleString('en-US', {
      minimumFractionDigits: currency.decimals,
      maximumFractionDigits: currency.decimals,
    });
    return (isNegative ? '-' : '') + currency.symbol + formatted;
  }
`;

function renderExperiencePage() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${EXPERIENCE_TITLE}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #111827;
      background: #f9fafb;
    }
    header#navigation-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 24px;
      background: #ffffff;
      border-bottom: 1px solid #e5e7eb;
    }
    .brand { font-size: 20px; font-weight: 700; color: #e11d48; }
    .header-actions { display: flex; align-items: center; gap: 16px; }
    .cart-wrap {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 8px;
      cursor: pointer;
    }
    #cart-badge {
      font-size: 13px;
      font-weight: 600;
      color: #e11d48;
    }
    #cart-toast {
      position: fixed;
      top: 16px;
      right: 16px;
      background: #111827;
      color: #ffffff;
      padding: 12px 16px;
      border-radius: 8px;
      font-size: 14px;
      z-index: 1000;
      display: none;
    }
    main {
      max-width: 960px;
      margin: 24px auto;
      padding: 0 24px 64px;
    }
    h1 { font-size: 28px; margin: 0 0 16px; }
    .booking-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      padding: 16px;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
      position: relative;
    }
    .trigger-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 10px 14px;
      border: 1px solid #d1d5db;
      border-radius: 8px;
      background: #ffffff;
      cursor: pointer;
      user-select: none;
      font-size: 14px;
    }
    .trigger-btn:hover { border-color: #9ca3af; }
    .btn-select-options {
      padding: 10px 18px;
      background: #e11d48;
      color: #ffffff;
      border-radius: 8px;
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
      user-select: none;
    }
    .popup-panel {
      margin-top: 12px;
      padding: 16px;
      background: #ffffff;
      border: 1px solid #d1d5db;
      border-radius: 12px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
    }
    .guest-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 0;
      border-bottom: 1px solid #f3f4f6;
    }
    .counter-controls {
      display: inline-flex;
      align-items: center;
      gap: 12px;
    }
    .counter-controls button {
      width: 30px;
      height: 30px;
      border: 1px solid #d1d5db;
      border-radius: 50%;
      background: #ffffff;
      cursor: pointer;
      font-size: 16px;
    }
    .counter-controls button:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
    .guest-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 14px;
    }
    #reset-guests-btn {
      background: transparent;
      border: 1px solid #d1d5db;
      border-radius: 6px;
      padding: 8px 14px;
      cursor: pointer;
    }
    #apply-guests-btn {
      background: #111827;
      color: #ffffff;
      border-radius: 6px;
      padding: 8px 16px;
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
      user-select: none;
    }
    .calendar-nav-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    .cal-nav {
      width: 28px;
      height: 28px;
      cursor: pointer;
    }
    .calendar-months {
      display: grid;
      grid-template-columns: repeat(2, minmax(240px, 1fr));
      gap: 24px;
    }
    .cal-month-title {
      text-align: center;
      font-weight: 600;
      margin-bottom: 8px;
    }
    .cal-table {
      width: 100%;
      border-collapse: collapse;
      text-align: center;
    }
    .cal-table th {
      font-size: 12px;
      color: #6b7280;
      padding: 6px 4px;
    }
    .cal-table td {
      padding: 8px 4px;
      font-size: 14px;
      border-radius: 6px;
      user-select: none;
    }
    .cal-day-disabled {
      cursor: default;
      opacity: 0.4;
      text-decoration-line: line-through;
    }
    .cal-day-enabled {
      cursor: pointer;
      opacity: 1;
      text-decoration-line: none;
    }
    .cal-day-enabled:hover {
      background: #fee2e2;
    }
    .cal-day-selected {
      background: #e11d48;
      color: #ffffff;
    }
    .top-total-row {
      margin-top: 16px;
      padding: 14px 18px;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 18px;
      font-weight: 700;
    }
    .options-section {
      margin-top: 20px;
      padding: 20px;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
    }
    .available-options-heading {
      font-size: 16px;
      font-weight: 600;
      margin-bottom: 12px;
    }
    .option-card {
      border: 1px solid #e5e7eb;
      border-radius: 10px;
      padding: 16px;
    }
    .option-title {
      font-size: 18px;
      font-weight: 700;
      margin-bottom: 12px;
    }
    .time-slots-list {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin: 12px 0 16px;
    }
    .time-slot {
      padding: 8px 14px;
      border: 1px solid #d1d5db;
      border-radius: 8px;
      cursor: pointer;
      font-size: 14px;
      user-select: none;
    }
    .time-slot.selected {
      border-color: #e11d48;
      background: #fff1f2;
      color: #be123c;
      font-weight: 600;
    }
    .option-footer {
      border-top: 1px solid #f3f4f6;
      padding-top: 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .price-breakdown {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 14px;
      color: #374151;
    }
    .taxes-note {
      font-size: 12px;
      color: #6b7280;
    }
    .bottom-total-price {
      font-size: 20px;
      font-weight: 700;
    }
    .option-actions {
      display: flex;
      gap: 12px;
      margin-top: 8px;
    }
    .action-btn {
      padding: 10px 20px;
      border-radius: 8px;
      font-weight: 600;
      font-size: 14px;
      user-select: none;
      text-align: center;
    }
    .action-cart {
      border: 1px solid #111827;
      background: #ffffff;
      color: #111827;
    }
    .action-book {
      background: #e11d48;
      color: #ffffff;
    }
    footer {
      max-width: 960px;
      margin: 0 auto 32px;
      padding: 16px 24px;
      border-top: 1px solid #e5e7eb;
      display: flex;
      justify-content: flex-end;
    }
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 900;
    }
    .modal-card {
      background: #ffffff;
      border-radius: 12px;
      padding: 20px 24px;
      width: 100%;
      max-width: 420px;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.2);
    }
    .dialog-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 14px;
    }
    .currency-options {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 12px;
    }
    .currency-options button {
      padding: 10px 12px;
      border: 1px solid #d1d5db;
      border-radius: 8px;
      background: #ffffff;
      text-align: left;
      cursor: pointer;
    }
    .currency-options button.active {
      border-color: #e11d48;
      background: #fff1f2;
      font-weight: 600;
    }
    .warning-title {
      font-size: 18px;
      font-weight: 700;
      margin-bottom: 8px;
      color: #b91c1c;
    }
    .warning-message {
      font-size: 14px;
      margin-bottom: 16px;
      color: #374151;
    }
  </style>
</head>
<body>
  <header id="navigation-header">
    <div class="brand">byFood</div>
    <div class="header-actions">
      <button type="button" id="lang-currency-btn" aria-label="Language and Currency Settings">Language &amp; Currency</button>
      <div class="cart-wrap">
        <img src="/static/cart.svg" alt="cart" width="24" height="24" />
        <span id="cart-badge"></span>
      </div>
    </div>
  </header>

  <div id="cart-toast" role="status">Item added to your cart</div>

  <!-- Hidden floating Book Now button matching real byFood DOM structure -->
  <button type="button" style="display: none;">Book Now</button>

  <main>
    <h1>${EXPERIENCE_TITLE}</h1>

    <div class="booking-bar">
      <div role="button" tabindex="0" id="guest-btn" class="trigger-btn"><span>Guest</span> <span id="guest-btn-value">Adult x2</span></div>
      <div role="button" tabindex="0" id="date-btn" class="trigger-btn"><span>Date</span> <span id="date-btn-value">Add dates</span></div>
      <div id="select-options-btn" class="btn-select-options">Select Options</div>
    </div>

    <div id="guest-popup" class="popup-panel" style="display: none;">
      <div class="guest-row">
        <span>Adult</span>
        <div class="counter-controls">
          <button type="button" aria-label="Decrease Adult" id="dec-adult">-</button>
          <span aria-live="polite" id="count-adult">2</span>
          <button type="button" aria-label="Increase Adult" id="inc-adult">+</button>
        </div>
      </div>
      <div class="guest-row">
        <span>Child</span>
        <div class="counter-controls">
          <button type="button" aria-label="Decrease Child" id="dec-child" disabled>-</button>
          <span aria-live="polite" id="count-child">0</span>
          <button type="button" aria-label="Increase Child" id="inc-child">+</button>
        </div>
      </div>
      <div class="guest-row">
        <span>Infant</span>
        <div class="counter-controls">
          <button type="button" aria-label="Decrease Infant" id="dec-infant" disabled>-</button>
          <span aria-live="polite" id="count-infant">0</span>
          <button type="button" aria-label="Increase Infant" id="inc-infant">+</button>
        </div>
      </div>
      <div class="guest-footer">
        <button type="button" id="reset-guests-btn">Reset</button>
        <div id="apply-guests-btn">Apply</div>
      </div>
    </div>

    <div id="calendar-popup" class="popup-panel" style="display: none;">
      <div class="calendar-nav-bar">
        <img src="/static/chevron-left-bg.svg" alt="Previous month" id="cal-prev" class="cal-nav" />
        <img src="/static/chevron-right-bg.svg" alt="Next month" id="cal-next" class="cal-nav" />
      </div>
      <div class="calendar-months">
        <div class="cal-month-col">
          <div id="cal-header-0" class="cal-month-title"></div>
          <table class="cal-table" id="cal-table-0">
            <thead>
              <tr><th>Su</th><th>Mo</th><th>Tu</th><th>We</th><th>Th</th><th>Fr</th><th>Sa</th></tr>
            </thead>
            <tbody id="cal-body-0"></tbody>
          </table>
        </div>
        <div class="cal-month-col">
          <div id="cal-header-1" class="cal-month-title"></div>
          <table class="cal-table" id="cal-table-1">
            <thead>
              <tr><th>Su</th><th>Mo</th><th>Tu</th><th>We</th><th>Th</th><th>Fr</th><th>Sa</th></tr>
            </thead>
            <tbody id="cal-body-1"></tbody>
          </table>
        </div>
      </div>
    </div>

    <div id="top-total-section" class="top-total-row" style="display: none;">
      <span>Total</span>
      <span id="top-total-price"></span>
    </div>

    <div id="options-section" class="options-section" style="display: none;">
      <div class="available-options-heading">Choose from 1 available options</div>
      <div class="option-card">
        <div class="option-title">${OPTION_NAME}</div>
        <div id="loading-slots" style="display: none;">Loading time slots...</div>
        <div id="no-slots-container"></div>
        <div id="time-slots-list" class="time-slots-list"></div>
        <div id="option-footer" class="option-footer">
          <div id="price-breakdown" class="price-breakdown"></div>
          <div class="taxes-note">All taxes and fees included</div>
          <div id="bottom-total-price" class="bottom-total-price"></div>
          <div class="option-actions">
            <div id="add-to-cart-btn" class="action-btn action-cart" disabled="" style="pointer-events: none; opacity: 0.65;">Add to Cart</div>
            <div id="book-now-btn" class="action-btn action-book" disabled="" style="pointer-events: none; opacity: 0.65;">Book Now</div>
          </div>
        </div>
      </div>
    </div>
  </main>

  <footer>
    <button type="button" id="select-currency-btn" aria-label="Select currency">USD</button>
  </footer>

  <div id="currency-dialog" role="dialog" aria-modal="true" aria-label="Language and Currency Settings" class="modal-backdrop" style="display: none;">
    <div class="modal-card">
      <div class="dialog-header">
        <button type="button" id="currency-tab-btn">Currency</button>
        <button type="button" id="close-currency-dialog" aria-label="Close">×</button>
      </div>
      <div id="currency-options-panel" class="currency-options">
        <button type="button" data-currency-id="2">US Dollar USD</button>
        <button type="button" data-currency-id="6">Euro EUR</button>
        <button type="button" data-currency-id="1">Japanese Yen JPY</button>
      </div>
    </div>
  </div>

  <div id="warning-modal" role="alertdialog" aria-modal="true" class="modal-backdrop" style="display: none;">
    <div class="modal-card">
      <div class="warning-title">Warning</div>
      <div id="warning-message" class="warning-message"></div>
      <button type="button" id="warning-ok-btn">OK</button>
    </div>
  </div>

  <script>
    (function () {
      ${SHARED_CURRENCY_SCRIPT}

      const UNIT_PRICES_JPY = { adult: 70000, child: 62000, infant: 53000 };
      const MAX_GUESTS = 4;
      const MIN_GUESTS = 2;

      function getTodayJst() {
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone: 'Asia/Tokyo',
          year: 'numeric',
          month: 'numeric',
          day: 'numeric',
        }).formatToParts(new Date());
        return {
          year: Number(parts.find((p) => p.type === 'year').value),
          month: Number(parts.find((p) => p.type === 'month').value),
          day: Number(parts.find((p) => p.type === 'day').value),
        };
      }

      function dateKey(year, month, day) {
        return year * 10000 + month * 100 + day;
      }

      function addMonths(year, month, offset) {
        const total = year * 12 + (month - 1) + offset;
        return {
          year: Math.floor(total / 12),
          month: (total % 12) + 1,
        };
      }

      function formatMonthYear(year, month) {
        const utcNoon = new Date(Date.UTC(year, month - 1, 1, 12, 0, 0));
        return new Intl.DateTimeFormat('en-US', {
          timeZone: 'UTC',
          month: 'long',
          year: 'numeric',
        }).format(utcNoon);
      }

      function formatDateLabel(year, month, day) {
        const utcNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
        return new Intl.DateTimeFormat('en-US', {
          timeZone: 'UTC',
          month: 'short',
          day: 'numeric',
        }).format(utcNoon);
      }

      const todayJst = getTodayJst();

      const state = {
        adults: 2,
        children: 0,
        infants: 0,
        snapshotOnOpen: null,
        baseMonth: { year: todayJst.year, month: todayJst.month },
        selectedDate: null,
        timeSlots: [],
        selectedSlot: null,
        cartToastTimer: null,
      };

      const els = {
        guestBtn: document.getElementById('guest-btn'),
        guestBtnValue: document.getElementById('guest-btn-value'),
        dateBtn: document.getElementById('date-btn'),
        dateBtnValue: document.getElementById('date-btn-value'),
        selectOptionsBtn: document.getElementById('select-options-btn'),
        guestPopup: document.getElementById('guest-popup'),
        decAdult: document.getElementById('dec-adult'),
        incAdult: document.getElementById('inc-adult'),
        countAdult: document.getElementById('count-adult'),
        decChild: document.getElementById('dec-child'),
        incChild: document.getElementById('inc-child'),
        countChild: document.getElementById('count-child'),
        decInfant: document.getElementById('dec-infant'),
        incInfant: document.getElementById('inc-infant'),
        countInfant: document.getElementById('count-infant'),
        resetGuestsBtn: document.getElementById('reset-guests-btn'),
        applyGuestsBtn: document.getElementById('apply-guests-btn'),
        calendarPopup: document.getElementById('calendar-popup'),
        calPrev: document.getElementById('cal-prev'),
        calNext: document.getElementById('cal-next'),
        calHeader0: document.getElementById('cal-header-0'),
        calHeader1: document.getElementById('cal-header-1'),
        calBody0: document.getElementById('cal-body-0'),
        calBody1: document.getElementById('cal-body-1'),
        topTotalSection: document.getElementById('top-total-section'),
        topTotalPrice: document.getElementById('top-total-price'),
        optionsSection: document.getElementById('options-section'),
        loadingSlots: document.getElementById('loading-slots'),
        noSlotsContainer: document.getElementById('no-slots-container'),
        timeSlotsList: document.getElementById('time-slots-list'),
        priceBreakdown: document.getElementById('price-breakdown'),
        bottomTotalPrice: document.getElementById('bottom-total-price'),
        addToCartBtn: document.getElementById('add-to-cart-btn'),
        bookNowBtn: document.getElementById('book-now-btn'),
        cartBadge: document.getElementById('cart-badge'),
        cartToast: document.getElementById('cart-toast'),
        langCurrencyBtn: document.getElementById('lang-currency-btn'),
        selectCurrencyBtn: document.getElementById('select-currency-btn'),
        currencyDialog: document.getElementById('currency-dialog'),
        currencyTabBtn: document.getElementById('currency-tab-btn'),
        closeCurrencyDialog: document.getElementById('close-currency-dialog'),
        currencyOptionBtns: Array.from(document.querySelectorAll('#currency-options-panel button[data-currency-id]')),
        warningModal: document.getElementById('warning-modal'),
        warningMessage: document.getElementById('warning-message'),
        warningOkBtn: document.getElementById('warning-ok-btn'),
      };

      function getTotalGuests() {
        return state.adults + state.children + state.infants;
      }

      function getTotalJpy() {
        return (
          state.adults * UNIT_PRICES_JPY.adult +
          state.children * UNIT_PRICES_JPY.child +
          state.infants * UNIT_PRICES_JPY.infant
        );
      }

      function formatGuestSummary() {
        const parts = [];
        if (state.adults > 0) parts.push('Adult x' + state.adults);
        if (state.children > 0) parts.push('Child x' + state.children);
        if (state.infants > 0) parts.push('Infant x' + state.infants);
        return parts.length > 0 ? parts.join(', ') : 'Add guests';
      }

      function renderGuestCounters() {
        const total = getTotalGuests();
        els.countAdult.textContent = String(state.adults);
        els.countChild.textContent = String(state.children);
        els.countInfant.textContent = String(state.infants);

        els.decAdult.disabled = state.adults === 0;
        els.decChild.disabled = state.children === 0;
        els.decInfant.disabled = state.infants === 0;

        const atMax = total >= MAX_GUESTS;
        els.incAdult.disabled = atMax;
        els.incChild.disabled = atMax;
        els.incInfant.disabled = atMax;
      }

      function renderGuestTrigger() {
        els.guestBtnValue.textContent = formatGuestSummary();
      }

      function renderCartBadge() {
        const raw = window.localStorage.getItem('byfood_cart_count');
        const count = Number(raw || '0');
        els.cartBadge.textContent = Number.isInteger(count) && count > 0 ? String(count) : '';
      }

      function renderCurrencyUI() {
        const currency = getSelectedCurrency();
        els.selectCurrencyBtn.textContent = currency.code;
        for (const btn of els.currencyOptionBtns) {
          btn.classList.toggle('active', btn.dataset.currencyId === currency.id);
        }
        renderPricing();
      }

      function setActionButtonsEnabled(enabled) {
        const targets = [els.addToCartBtn, els.bookNowBtn];
        for (const el of targets) {
          if (enabled) {
            el.removeAttribute('disabled');
            el.style.pointerEvents = 'auto';
            el.style.opacity = '1';
            el.style.cursor = 'pointer';
          } else {
            el.setAttribute('disabled', '');
            el.style.pointerEvents = 'none';
            el.style.opacity = '0.65';
            el.style.cursor = 'default';
          }
        }
      }

      function renderPricing() {
        const totalGuests = getTotalGuests();
        if (!state.selectedDate || totalGuests <= 0) {
          els.topTotalSection.style.display = 'none';
          els.optionsSection.style.display = 'none';
          return;
        }

        const currency = getSelectedCurrency();
        const totalJpy = getTotalJpy();
        const totalDisplay = convertJpy(totalJpy, currency);
        const totalFormatted = formatDisplayAmount(totalDisplay, currency, false);

        els.topTotalPrice.textContent = totalFormatted;
        els.bottomTotalPrice.textContent = totalFormatted;

        els.priceBreakdown.innerHTML = '';
        const categories = [
          { count: state.adults, singular: 'Adult', plural: 'Adults', jpy: UNIT_PRICES_JPY.adult },
          { count: state.children, singular: 'Child', plural: 'Children', jpy: UNIT_PRICES_JPY.child },
          { count: state.infants, singular: 'Infant', plural: 'Infants', jpy: UNIT_PRICES_JPY.infant },
        ];

        for (const cat of categories) {
          if (cat.count <= 0) continue;
          const label = cat.count === 1 ? cat.singular : cat.plural;
          const unitDisplay = convertJpy(cat.jpy, currency);
          const line = document.createElement('div');
          line.textContent = cat.count + ' ' + label + ' x ' + formatDisplayAmount(unitDisplay, currency, false);
          els.priceBreakdown.appendChild(line);
        }

        els.topTotalSection.style.display = 'flex';
        els.optionsSection.style.display = 'block';
      }

      function renderTimeSlots() {
        els.timeSlotsList.innerHTML = '';
        els.noSlotsContainer.innerHTML = '';
        if (state.timeSlots.length === 0) {
          const emptyEl = document.createElement('div');
          emptyEl.textContent = 'No available time slots';
          els.noSlotsContainer.appendChild(emptyEl);
          setActionButtonsEnabled(false);
          return;
        }

        for (const slot of state.timeSlots) {
          const slotEl = document.createElement('div');
          slotEl.className = 'time-slot' + (state.selectedSlot === slot ? ' selected' : '');
          slotEl.textContent = slot;
          slotEl.addEventListener('click', () => {
            state.selectedSlot = slot;
            renderTimeSlots();
          });
          els.timeSlotsList.appendChild(slotEl);
        }

        setActionButtonsEnabled(state.selectedSlot !== null);
      }

      async function fetchMonthAvailability() {
        const monthStartTs = Math.floor(
          Date.UTC(state.baseMonth.year, state.baseMonth.month - 1, 1, 0, 0, 0) / 1000,
        );
        const guestCount = getTotalGuests();
        try {
          await fetch('/api/public/events/254/' + monthStartTs + '/0/false/0/' + guestCount, {
            cache: 'no-store',
          });
        } catch {
          // Non-fatal in mock UI
        }
      }

      function renderSingleMonth(tableIndex, year, month, headerEl, bodyEl) {
        headerEl.textContent = formatMonthYear(year, month);
        bodyEl.innerHTML = '';

        const firstDayOfWeek = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
        const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const daysInPrevMonth = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
        const todayNum = dateKey(todayJst.year, todayJst.month, todayJst.day);

        const cells = [];
        for (let i = firstDayOfWeek - 1; i >= 0; i--) {
          cells.push({ day: daysInPrevMonth - i, isCurrentMonth: false });
        }
        for (let d = 1; d <= daysInMonth; d++) {
          cells.push({ day: d, isCurrentMonth: true });
        }
        let nextDay = 1;
        while (cells.length % 7 !== 0) {
          cells.push({ day: nextDay++, isCurrentMonth: false });
        }

        for (let rowIdx = 0; rowIdx < cells.length; rowIdx += 7) {
          const tr = document.createElement('tr');
          for (let colIdx = 0; colIdx < 7; colIdx++) {
            const cell = cells[rowIdx + colIdx];
            const td = document.createElement('td');
            td.textContent = String(cell.day);

            const isSelectable =
              cell.isCurrentMonth && dateKey(year, month, cell.day) >= todayNum;

            if (isSelectable) {
              td.className = 'cal-day-enabled';
              if (
                state.selectedDate &&
                state.selectedDate.year === year &&
                state.selectedDate.month === month &&
                state.selectedDate.day === cell.day
              ) {
                td.classList.add('cal-day-selected');
              }
              td.addEventListener('click', () => {
                handleDateSelect({ year, month, day: cell.day }, tableIndex);
              });
            } else {
              td.className = 'cal-day-disabled';
            }

            tr.appendChild(td);
          }
          bodyEl.appendChild(tr);
        }
      }

      function renderCalendar() {
        const secondMonth = addMonths(state.baseMonth.year, state.baseMonth.month, 1);
        renderSingleMonth(0, state.baseMonth.year, state.baseMonth.month, els.calHeader0, els.calBody0);
        renderSingleMonth(1, secondMonth.year, secondMonth.month, els.calHeader1, els.calBody1);
      }

      async function handleDateSelect(dateObj, tableIndex) {
        state.selectedDate = dateObj;
        state.selectedSlot = null;
        state.timeSlots = [];

        if (tableIndex === 1) {
          state.baseMonth = { year: dateObj.year, month: dateObj.month };
        }

        els.calendarPopup.style.display = 'none';
        els.dateBtnValue.textContent = formatDateLabel(dateObj.year, dateObj.month, dateObj.day);

        const totalGuests = getTotalGuests();
        if (totalGuests > 0) {
          renderPricing();
          els.timeSlotsList.innerHTML = '';
          els.noSlotsContainer.innerHTML = '';
          els.loadingSlots.style.display = 'block';
          setActionButtonsEnabled(false);
        } else {
          els.topTotalSection.style.display = 'none';
          els.optionsSection.style.display = 'none';
        }

        const startTs = Math.floor(Date.UTC(dateObj.year, dateObj.month - 1, dateObj.day, 0, 0, 0) / 1000);
        const endTs = Math.floor(Date.UTC(dateObj.year, dateObj.month - 1, dateObj.day, 23, 59, 59) / 1000);

        try {
          const summaryPromise = fetch(
            '/api/public/events/254/' + startTs + '/' + endTs + '/false/0/' + totalGuests,
            { cache: 'no-store' },
          );
          const optionPromise = fetch(
            '/api/public/events/254/' + startTs + '/' + endTs + '/false/5/' + totalGuests,
            { cache: 'no-store' },
          );

          const [, optionRes] = await Promise.all([summaryPromise, optionPromise]);
          const optionData = optionRes.ok ? await optionRes.json() : { timeSlots: [] };
          const slots = Array.isArray(optionData.timeSlots) ? optionData.timeSlots : [];

          state.timeSlots = slots;
          state.selectedSlot = slots.length === 1 ? slots[0] : null;
        } catch {
          state.timeSlots = [];
          state.selectedSlot = null;
        } finally {
          els.loadingSlots.style.display = 'none';
          if (getTotalGuests() > 0) {
            renderPricing();
            renderTimeSlots();
          }
        }
      }

      function showWarning(message) {
        els.warningMessage.textContent = message;
        els.warningModal.style.display = 'flex';
      }

      function showCartToast() {
        els.cartToast.style.display = 'block';
        if (state.cartToastTimer) {
          clearTimeout(state.cartToastTimer);
        }
        state.cartToastTimer = setTimeout(() => {
          els.cartToast.style.display = 'none';
          state.cartToastTimer = null;
        }, 5000);
      }

      // Guest picker events
      els.guestBtn.addEventListener('click', () => {
        const isOpen = els.guestPopup.style.display !== 'none';
        if (isOpen) {
          els.guestPopup.style.display = 'none';
          return;
        }
        els.calendarPopup.style.display = 'none';
        state.snapshotOnOpen = {
          adults: state.adults,
          children: state.children,
          infants: state.infants,
        };
        renderGuestCounters();
        els.guestPopup.style.display = 'block';
      });

      els.decAdult.addEventListener('click', () => {
        if (state.adults > 0) {
          state.adults -= 1;
          renderGuestCounters();
        }
      });
      els.incAdult.addEventListener('click', () => {
        if (getTotalGuests() < MAX_GUESTS) {
          state.adults += 1;
          renderGuestCounters();
        }
      });
      els.decChild.addEventListener('click', () => {
        if (state.children > 0) {
          state.children -= 1;
          renderGuestCounters();
        }
      });
      els.incChild.addEventListener('click', () => {
        if (getTotalGuests() < MAX_GUESTS) {
          state.children += 1;
          renderGuestCounters();
        }
      });
      els.decInfant.addEventListener('click', () => {
        if (state.infants > 0) {
          state.infants -= 1;
          renderGuestCounters();
        }
      });
      els.incInfant.addEventListener('click', () => {
        if (getTotalGuests() < MAX_GUESTS) {
          state.infants += 1;
          renderGuestCounters();
        }
      });

      els.resetGuestsBtn.addEventListener('click', () => {
        state.adults = 0;
        state.children = 0;
        state.infants = 0;
        state.snapshotOnOpen = null;
        renderGuestCounters();
        renderGuestTrigger();
        els.guestPopup.style.display = 'none';
        renderPricing();
      });

      els.applyGuestsBtn.addEventListener('click', () => {
        const snap = state.snapshotOnOpen;
        const countsChanged =
          !snap ||
          snap.adults !== state.adults ||
          snap.children !== state.children ||
          snap.infants !== state.infants;

        state.snapshotOnOpen = null;
        els.guestPopup.style.display = 'none';
        renderGuestTrigger();
        renderPricing();

        if (countsChanged) {
          renderCalendar();
          els.calendarPopup.style.display = 'block';
          fetchMonthAvailability();
        }
      });

      // Calendar events
      els.dateBtn.addEventListener('click', () => {
        const isOpen = els.calendarPopup.style.display !== 'none';
        if (isOpen) {
          els.calendarPopup.style.display = 'none';
          return;
        }
        els.guestPopup.style.display = 'none';
        renderCalendar();
        els.calendarPopup.style.display = 'block';
        fetchMonthAvailability();
      });

      els.calPrev.addEventListener('click', () => {
        state.baseMonth = addMonths(state.baseMonth.year, state.baseMonth.month, -1);
        renderCalendar();
        fetchMonthAvailability();
      });

      els.calNext.addEventListener('click', () => {
        state.baseMonth = addMonths(state.baseMonth.year, state.baseMonth.month, 1);
        renderCalendar();
        fetchMonthAvailability();
      });

      // Select Options
      els.selectOptionsBtn.addEventListener('click', () => {
        if (getTotalGuests() === 0) {
          showWarning('Please select the number of guests before continuing.');
          return;
        }
        if (state.selectedDate) {
          els.optionsSection.scrollIntoView({ behavior: 'auto' });
        } else {
          renderCalendar();
          els.calendarPopup.style.display = 'block';
          fetchMonthAvailability();
        }
      });

      // Add to Cart
      els.addToCartBtn.addEventListener('click', async () => {
        if (els.addToCartBtn.hasAttribute('disabled') || !state.selectedSlot) return;

        const res = await fetch('/api/hybrit/carts/travel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            experienceId: 254,
            date: state.selectedDate,
            timeSlot: state.selectedSlot,
            adults: state.adults,
            children: state.children,
            infants: state.infants,
          }),
        });

        if (res.ok) {
          const current = Number(window.localStorage.getItem('byfood_cart_count') || '0');
          const next = (Number.isInteger(current) && current >= 0 ? current : 0) + 1;
          window.localStorage.setItem('byfood_cart_count', String(next));
          renderCartBadge();
          showCartToast();
        }
      });

      // Book Now
      els.bookNowBtn.addEventListener('click', async () => {
        if (els.bookNowBtn.hasAttribute('disabled') || !state.selectedSlot) return;

        if (getTotalGuests() < MIN_GUESTS) {
          showWarning('Please select at least 2 guest(s).');
          return;
        }
        if (state.adults < 1) {
          showWarning('Please add a minimum of one adult to proceed.');
          return;
        }

        const res = await fetch('/api/hybrit/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            experienceId: 254,
            title: ${JSON.stringify(EXPERIENCE_TITLE)},
            optionName: ${JSON.stringify(OPTION_NAME)},
            date: state.selectedDate,
            timeSlot: state.selectedSlot,
            adults: state.adults,
            children: state.children,
            infants: state.infants,
            totalJpy: getTotalJpy(),
          }),
        });

        if (res.ok) {
          const data = await res.json();
          window.location.assign('/checkout?booking=' + encodeURIComponent(data.UUID));
        }
      });

      // Currency dialog events
      function openCurrencyDialog() {
        renderCurrencyUI();
        els.currencyDialog.style.display = 'flex';
      }

      els.langCurrencyBtn.addEventListener('click', openCurrencyDialog);
      els.selectCurrencyBtn.addEventListener('click', openCurrencyDialog);
      els.currencyTabBtn.addEventListener('click', () => {
        document.getElementById('currency-options-panel').style.display = 'flex';
      });
      els.closeCurrencyDialog.addEventListener('click', () => {
        els.currencyDialog.style.display = 'none';
      });

      for (const btn of els.currencyOptionBtns) {
        btn.addEventListener('click', () => {
          setCurrencyCookie(btn.dataset.currencyId);
          renderCurrencyUI();
        });
      }

      // Warning modal close
      els.warningOkBtn.addEventListener('click', () => {
        els.warningModal.style.display = 'none';
      });

      // Initial render
      renderGuestCounters();
      renderGuestTrigger();
      renderCartBadge();
      renderCurrencyUI();
      renderCalendar();
      fetchMonthAvailability();
    })();
  </script>
</body>
</html>`;
}

function renderCheckoutPage() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Checkout - byFood</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #111827;
      background: #f9fafb;
    }
    header#navigation-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 24px;
      background: #ffffff;
      border-bottom: 1px solid #e5e7eb;
    }
    .brand { font-size: 20px; font-weight: 700; color: #e11d48; }
    .checkout-layout {
      max-width: 1080px;
      margin: 24px auto;
      padding: 0 24px 64px;
      display: grid;
      grid-template-columns: minmax(0, 1.6fr) minmax(280px, 1fr);
      gap: 24px;
      align-items: start;
    }
    .card {
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
      padding: 24px;
    }
    h1 { font-size: 24px; margin: 0 0 16px; }
    h2 { font-size: 22px; margin: 0 0 16px; }
    .warning-banner {
      padding: 12px 14px;
      margin-bottom: 16px;
      border-radius: 8px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #b91c1c;
      font-size: 14px;
      font-weight: 500;
    }
    .form-field {
      margin-bottom: 16px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      position: relative;
    }
    .field-label {
      font-size: 14px;
      font-weight: 600;
      color: #374151;
    }
    input[type="text"],
    input[type="tel"] {
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      padding: 10px 12px;
      font-size: 14px;
      border: 1px solid rgb(209, 213, 219);
      border-radius: 8px;
      background: #ffffff;
      color: #111827;
      outline: none;
    }
    input:disabled {
      background: #f3f4f6;
      color: #9ca3af;
      cursor: not-allowed;
    }
    .input-error {
      border: 1px solid rgb(255, 0, 11) !important;
    }
    .field-error {
      font-size: 12px;
      color: #dc2626;
      margin: 2px 0 0;
    }
    .gender-wrapper {
      position: relative;
    }
    .gender-dropdown {
      position: absolute;
      top: calc(100% + 4px);
      left: 0;
      right: 0;
      background: #ffffff;
      border: 1px solid #d1d5db;
      border-radius: 8px;
      box-shadow: 0 10px 20px rgba(0, 0, 0, 0.1);
      z-index: 50;
      overflow: hidden;
    }
    .gender-option {
      padding: 10px 12px;
      font-size: 14px;
      cursor: pointer;
    }
    .gender-option:hover {
      background: #f3f4f6;
    }
    .phone-number-container {
      display: flex;
      align-items: stretch;
      border: 1px solid rgb(209, 213, 219);
      border-radius: 8px;
      overflow: hidden;
      background: #ffffff;
    }
    .phone-number-container.phone-error {
      border: 1px solid rgb(255, 77, 85) !important;
    }
    .phone-country-select {
      padding: 10px 12px;
      min-width: 130px;
      border-right: 1px solid #e5e7eb;
      font-size: 14px;
      cursor: pointer;
      display: flex;
      align-items: center;
      background: #f9fafb;
      user-select: none;
    }
    .phone-number-container input[type="tel"] {
      border: none;
      border-radius: 0;
      flex: 1;
    }
    .dietary-section {
      margin: 20px 0;
      padding-top: 16px;
      border-top: 1px solid #f3f4f6;
    }
    .section-subtitle {
      font-size: 15px;
      font-weight: 600;
      margin-bottom: 10px;
      display: block;
    }
    .dietary-choices {
      display: flex;
      gap: 12px;
      margin-bottom: 10px;
    }
    .dietary-choice {
      padding: 8px 20px;
      border: 1px solid #d1d5db;
      border-radius: 8px;
      cursor: pointer;
      font-size: 14px;
      user-select: none;
    }
    .dietary-choice.selected {
      border-color: #e11d48;
      background: #fff1f2;
      color: #be123c;
      font-weight: 600;
    }
    .dietary-options-list {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin-top: 10px;
    }
    .dietary-checkbox-label {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      cursor: pointer;
    }
    .promo-section {
      margin: 20px 0;
      padding-top: 16px;
      border-top: 1px solid #f3f4f6;
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 8px;
      align-items: center;
    }
    .promo-section .section-subtitle,
    .promo-section #promo-error,
    .promo-section #applied-promo-badge {
      grid-column: 1 / -1;
      margin: 0;
    }
    #apply-promo-btn {
      padding: 10px 18px;
      border: none;
      border-radius: 8px;
      background: #111827;
      color: #ffffff;
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
    }
    .applied-promo-badge {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      background: #ecfdf5;
      border: 1px solid #6ee7b7;
      color: #065f46;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 600;
      justify-self: start;
    }
    #remove-promo-btn {
      border: none;
      background: transparent;
      color: #065f46;
      cursor: pointer;
      font-size: 14px;
      padding: 0 2px;
    }
    .primary-btn {
      width: 100%;
      padding: 12px 18px;
      border: none;
      border-radius: 8px;
      background: #e11d48;
      color: #ffffff;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      margin-top: 8px;
    }
    .secondary-btn {
      padding: 10px 16px;
      border: 1px solid #d1d5db;
      border-radius: 8px;
      background: #ffffff;
      color: #111827;
      font-size: 14px;
      cursor: pointer;
    }
    .payment-options {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-bottom: 20px;
    }
    .payment-option {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 14px;
      border: 1px solid #d1d5db;
      border-radius: 8px;
      cursor: pointer;
    }
    .payment-actions {
      display: flex;
      gap: 12px;
      align-items: center;
    }
    .payment-actions .primary-btn {
      margin-top: 0;
      flex: 1;
    }
    aside#booking-summary h3 {
      margin: 0 0 12px;
      font-size: 18px;
    }
    .summary-meta {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 14px;
      color: #374151;
      padding-bottom: 14px;
      border-bottom: 1px solid #f3f4f6;
    }
    .summary-title {
      font-size: 16px;
      font-weight: 700;
      color: #111827;
    }
    .summary-guests {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 4px;
    }
    .summary-totals {
      padding-top: 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .summary-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 15px;
    }
    .summary-row.total-row {
      font-size: 17px;
      font-weight: 700;
      padding-top: 8px;
      border-top: 1px solid #e5e7eb;
    }
    .summary-row.discount-row {
      color: #059669;
    }
    .country-dialog {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 900;
    }
    .country-dialog-card {
      background: #ffffff;
      border-radius: 12px;
      padding: 16px;
      width: 100%;
      max-width: 380px;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.2);
    }
    .country-listbox {
      margin-top: 10px;
      max-height: 260px;
      overflow-y: auto;
      border: 1px solid #e5e7eb;
      border-radius: 8px;
    }
    .country-option {
      padding: 10px 12px;
      font-size: 14px;
      cursor: pointer;
    }
    .country-option:hover {
      background: #f3f4f6;
    }
  </style>
</head>
<body>
  <header id="navigation-header">
    <div class="brand">byFood</div>
  </header>

  <div class="checkout-layout">
    <main>
      <div id="step-1-container" class="card">
        <h1>Booking Details</h1>

        <div id="required-warning-banner" class="warning-banner" role="alert" style="display: none;">Almost done! Fill in the required details to continue.</div>

        <form id="booking-form" novalidate>
          <div class="form-field" id="field-full-name">
            <span class="field-label">Full name</span>
            <input type="text" id="input-full-name" placeholder="Enter your full name" autocomplete="name" />
            <div class="field-error" id="error-full-name" style="display: none;">This field is required</div>
          </div>

          <div class="form-field" id="field-email">
            <span class="field-label">Email</span>
            <input type="text" id="input-email" placeholder="Enter your email" autocomplete="email" />
            <div class="field-error" id="error-email" style="display: none;"></div>
          </div>

          <div class="form-field" id="field-gender">
            <span class="field-label">Gender</span>
            <div class="gender-wrapper">
              <input type="text" id="input-gender" readonly placeholder="Select gender" />
              <div id="gender-dropdown" class="gender-dropdown" style="display: none;">
                <div class="gender-option" data-gender="Male">Male</div>
                <div class="gender-option" data-gender="Female">Female</div>
                <div class="gender-option" data-gender="Nonbinary">Nonbinary</div>
                <div class="gender-option" data-gender="Prefer not say">Prefer not say</div>
              </div>
            </div>
            <div class="field-error" id="error-gender" style="display: none;">This field is required</div>
          </div>

          <div class="form-field" id="field-phone">
            <span class="field-label">Phone number</span>
            <div id="phone-number-container" class="phone-number-container">
              <div role="combobox" tabindex="0" aria-haspopup="dialog" aria-expanded="false" id="phone-country-select" class="phone-country-select">
                <span id="phone-country-label">Select country</span>
              </div>
              <input type="tel" id="input-phone" disabled placeholder="Enter phone number" />
            </div>
            <div class="field-error" id="error-phone" style="display: none;">This field is required</div>
          </div>

          <div id="dietary-section" class="dietary-section">
            <span class="section-subtitle">Dietary restrictions and allergies</span>
            <div class="dietary-choices">
              <div id="dietary-no" class="dietary-choice" tabindex="0">No</div>
              <div id="dietary-yes" class="dietary-choice" tabindex="0">Yes</div>
            </div>
            <div id="dietary-options-list" class="dietary-options-list" style="display: none;">
              <label class="dietary-checkbox-label"><input type="checkbox" value="Gluten-free" /> Gluten-free</label>
              <label class="dietary-checkbox-label"><input type="checkbox" value="Halal" /> Halal</label>
              <label class="dietary-checkbox-label"><input type="checkbox" value="Kosher" /> Kosher</label>
              <label class="dietary-checkbox-label"><input type="checkbox" value="Vegan" /> Vegan</label>
              <label class="dietary-checkbox-label"><input type="checkbox" value="Vegetarian" /> Vegetarian</label>
              <label class="dietary-checkbox-label"><input type="checkbox" value="Pescetarian" /> Pescetarian</label>
              <label class="dietary-checkbox-label"><input type="checkbox" value="Dairy-free" /> Dairy-free</label>
              <label class="dietary-checkbox-label"><input type="checkbox" value="Nut allergy" /> Nut allergy</label>
              <label class="dietary-checkbox-label"><input type="checkbox" value="Other" /> Other</label>
            </div>
            <div class="field-error" id="error-dietary" style="display: none;">This field is required</div>
          </div>

          <div id="promo-section" class="promo-section">
            <span class="section-subtitle">Promotional code</span>
            <input type="text" id="input-promo-code" placeholder="Promotional code" />
            <button type="button" id="apply-promo-btn">Apply</button>
            <p id="promo-error" class="field-error" style="display: none;"></p>
            <p id="applied-promo-badge" class="applied-promo-badge" style="display: none;">
              <span id="applied-promo-code"></span>
              <button type="button" id="remove-promo-btn" aria-label="Remove promo code">✕</button>
            </p>
          </div>

          <button type="button" id="continue-btn" class="primary-btn">Continue</button>
        </form>
      </div>

      <div id="step-2-container" class="card" style="display: none;">
        <h2>Select your payment method</h2>
        <div class="payment-options">
          <label class="payment-option">
            <input type="radio" name="paymentMethod" value="card" checked />
            <span>Credit/Debit Card</span>
          </label>
          <label class="payment-option">
            <input type="radio" name="paymentMethod" value="paypal" />
            <span>PayPal</span>
          </label>
        </div>
        <div class="payment-actions">
          <button type="button" id="back-to-details-btn" class="secondary-btn">Back</button>
          <button type="button" id="confirm-pay-btn" class="primary-btn">Confirm and Pay</button>
        </div>
        <p id="payment-confirmation" style="display: none; margin-top: 14px; color: #065f46; font-weight: 600;"></p>
      </div>
    </main>

    <aside aria-label="Booking Summary" id="booking-summary" class="card">
      <h3>Booking Summary</h3>
      <div class="summary-meta">
        <div id="summary-title" class="summary-title"></div>
        <div id="summary-date"></div>
        <div id="summary-time"></div>
        <div id="summary-guests" class="summary-guests"></div>
      </div>
      <div id="summary-totals" class="summary-totals"></div>
    </aside>
  </div>

  <div role="dialog" aria-label="Select country" id="country-dialog" class="country-dialog" style="display: none;">
    <div class="country-dialog-card">
      <input type="text" id="country-search-input" placeholder="Search country…" />
      <div role="listbox" id="country-listbox" class="country-listbox"></div>
    </div>
  </div>

  <script>
    (function () {
      ${SHARED_CURRENCY_SCRIPT}

      const COUNTRIES = [
        { name: 'Japan', dial: '+81' },
        { name: 'Indonesia', dial: '+62' },
        { name: 'United States', dial: '+1' },
        { name: 'United Kingdom', dial: '+44' },
        { name: 'Australia', dial: '+61' },
        { name: 'Singapore', dial: '+65' },
        { name: 'South Korea', dial: '+82' },
        { name: 'France', dial: '+33' },
        { name: 'Germany', dial: '+49' },
      ];

      const EMAIL_PATTERN = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;

      const state = {
        booking: null,
        selectedCountry: null,
        dietaryChoice: null,
        appliedPromo: null,
        lastCheckedEmail: '',
      };

      const els = {
        step1: document.getElementById('step-1-container'),
        step2: document.getElementById('step-2-container'),
        warningBanner: document.getElementById('required-warning-banner'),
        fullNameInput: document.getElementById('input-full-name'),
        fullNameError: document.getElementById('error-full-name'),
        emailInput: document.getElementById('input-email'),
        emailError: document.getElementById('error-email'),
        genderInput: document.getElementById('input-gender'),
        genderDropdown: document.getElementById('gender-dropdown'),
        genderOptions: Array.from(document.querySelectorAll('#gender-dropdown .gender-option')),
        genderError: document.getElementById('error-gender'),
        phoneContainer: document.getElementById('phone-number-container'),
        phoneCountrySelect: document.getElementById('phone-country-select'),
        phoneCountryLabel: document.getElementById('phone-country-label'),
        phoneInput: document.getElementById('input-phone'),
        phoneError: document.getElementById('error-phone'),
        countryDialog: document.getElementById('country-dialog'),
        countrySearchInput: document.getElementById('country-search-input'),
        countryListbox: document.getElementById('country-listbox'),
        dietaryNo: document.getElementById('dietary-no'),
        dietaryYes: document.getElementById('dietary-yes'),
        dietaryOptionsList: document.getElementById('dietary-options-list'),
        dietaryCheckboxes: Array.from(document.querySelectorAll('#dietary-options-list input[type="checkbox"]')),
        dietaryError: document.getElementById('error-dietary'),
        promoInput: document.getElementById('input-promo-code'),
        applyPromoBtn: document.getElementById('apply-promo-btn'),
        promoError: document.getElementById('promo-error'),
        appliedPromoBadge: document.getElementById('applied-promo-badge'),
        appliedPromoCode: document.getElementById('applied-promo-code'),
        removePromoBtn: document.getElementById('remove-promo-btn'),
        continueBtn: document.getElementById('continue-btn'),
        backToDetailsBtn: document.getElementById('back-to-details-btn'),
        confirmPayBtn: document.getElementById('confirm-pay-btn'),
        paymentConfirmation: document.getElementById('payment-confirmation'),
        summaryTitle: document.getElementById('summary-title'),
        summaryDate: document.getElementById('summary-date'),
        summaryTime: document.getElementById('summary-time'),
        summaryGuests: document.getElementById('summary-guests'),
        summaryTotals: document.getElementById('summary-totals'),
      };

      function formatSummaryDate(d) {
        if (!d || !d.year || !d.month || !d.day) return '';
        const utcNoon = new Date(Date.UTC(d.year, d.month - 1, d.day, 12, 0, 0));
        const monthName = new Intl.DateTimeFormat('en-US', {
          timeZone: 'UTC',
          month: 'long',
        }).format(utcNoon);
        return monthName + ' ' + d.day + ' ' + d.year;
      }

      function renderSummary() {
        if (!state.booking) return;
        const b = state.booking;
        const currency = getSelectedCurrency();

        els.summaryTitle.textContent = b.title || ${JSON.stringify(EXPERIENCE_TITLE)};
        els.summaryDate.textContent = formatSummaryDate(b.date);
        els.summaryTime.textContent = b.timeSlot || '';

        els.summaryGuests.innerHTML = '';
        const guestEntries = [
          { count: Number(b.adults || 0), label: 'Adult' },
          { count: Number(b.children || 0), label: 'Child' },
          { count: Number(b.infants || 0), label: 'Infant' },
        ];
        for (const entry of guestEntries) {
          if (entry.count <= 0) continue;
          const row = document.createElement('div');
          row.textContent = entry.count + ' ' + entry.label;
          els.summaryGuests.appendChild(row);
        }

        const totalJpy = Number(b.totalJpy || 0);
        const subtotalDisplay = convertJpy(totalJpy, currency);

        els.summaryTotals.innerHTML = '';

        let finalDisplay = subtotalDisplay;
        if (state.appliedPromo) {
          const discountDisplay = convertJpy(state.appliedPromo.discountJpy, currency);
          finalDisplay = roundAmount(Math.max(0, subtotalDisplay - discountDisplay), currency.decimals);

          const subtotalRow = document.createElement('div');
          subtotalRow.className = 'summary-row';
          const subtotalLabel = document.createElement('span');
          subtotalLabel.textContent = 'Subtotal (' + currency.code + ')';
          const subtotalVal = document.createElement('span');
          subtotalVal.textContent = formatDisplayAmount(subtotalDisplay, currency, false);
          subtotalRow.appendChild(subtotalLabel);
          subtotalRow.appendChild(subtotalVal);
          els.summaryTotals.appendChild(subtotalRow);

          const discountRow = document.createElement('div');
          discountRow.className = 'summary-row discount-row';
          const discountLabel = document.createElement('span');
          discountLabel.textContent = 'Discount (' + currency.code + ')';
          const discountVal = document.createElement('span');
          discountVal.textContent = formatDisplayAmount(discountDisplay, currency, true);
          discountRow.appendChild(discountLabel);
          discountRow.appendChild(discountVal);
          els.summaryTotals.appendChild(discountRow);
        }

        const totalRow = document.createElement('div');
        totalRow.className = 'summary-row total-row';
        const totalLabel = document.createElement('span');
        totalLabel.textContent = 'Total (' + currency.code + ')';
        const totalVal = document.createElement('span');
        totalVal.textContent = formatDisplayAmount(finalDisplay, currency, false);
        totalRow.appendChild(totalLabel);
        totalRow.appendChild(totalVal);
        els.summaryTotals.appendChild(totalRow);
      }

      async function hydrateBooking() {
        const params = new URLSearchParams(window.location.search);
        const uuid = params.get('booking') || ${JSON.stringify(DEFAULT_BOOKING.UUID)};
        const res = await fetch('/api/hybrit/bookings/' + encodeURIComponent(uuid) + '/checkout', {
          cache: 'no-store',
        });
        if (res.ok) {
          state.booking = await res.json();
          renderSummary();
        }
      }

      function renderCountryOptions(filterText) {
        const q = String(filterText || '').trim().toLowerCase();
        els.countryListbox.innerHTML = '';
        for (const country of COUNTRIES) {
          const displayText = country.name + ' (' + country.dial + ')';
          if (q && !displayText.toLowerCase().includes(q)) continue;
          const opt = document.createElement('div');
          opt.setAttribute('role', 'option');
          opt.className = 'country-option';
          opt.textContent = displayText;
          opt.addEventListener('click', () => {
            state.selectedCountry = country;
            els.phoneCountryLabel.textContent = country.name + ' (' + country.dial + ')';
            els.phoneInput.disabled = false;
            els.countryDialog.style.display = 'none';
            els.phoneCountrySelect.setAttribute('aria-expanded', 'false');
            els.phoneContainer.classList.remove('phone-error');
            els.phoneError.style.display = 'none';
          });
          els.countryListbox.appendChild(opt);
        }
      }

      // Field input listeners
      els.fullNameInput.addEventListener('input', () => {
        if (els.fullNameInput.value.trim()) {
          els.fullNameInput.classList.remove('input-error');
          els.fullNameError.style.display = 'none';
        }
      });

      els.emailInput.addEventListener('input', () => {
        if (els.emailInput.value.trim()) {
          els.emailInput.classList.remove('input-error');
          els.emailError.style.display = 'none';
        }
      });

      els.emailInput.addEventListener('blur', () => {
        const value = els.emailInput.value.trim();
        if (value && EMAIL_PATTERN.test(value) && value !== state.lastCheckedEmail) {
          state.lastCheckedEmail = value;
          fetch('/api/auth/emailCheck', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: value }),
          }).catch(() => {});
        }
      });

      // Gender dropdown
      els.genderInput.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = els.genderDropdown.style.display !== 'none';
        els.genderDropdown.style.display = isOpen ? 'none' : 'block';
      });

      for (const opt of els.genderOptions) {
        opt.addEventListener('click', (e) => {
          e.stopPropagation();
          els.genderInput.value = opt.dataset.gender || opt.textContent.trim();
          els.genderDropdown.style.display = 'none';
          els.genderInput.classList.remove('input-error');
          els.genderError.style.display = 'none';
        });
      }

      document.addEventListener('click', (e) => {
        if (!els.genderDropdown.contains(e.target) && e.target !== els.genderInput) {
          els.genderDropdown.style.display = 'none';
        }
      });

      // Phone country selector & digit-only input
      els.phoneCountrySelect.addEventListener('click', () => {
        els.countrySearchInput.value = '';
        renderCountryOptions('');
        els.countryDialog.style.display = 'flex';
        els.phoneCountrySelect.setAttribute('aria-expanded', 'true');
        els.countrySearchInput.focus();
      });

      els.countryDialog.addEventListener('click', (e) => {
        if (e.target === els.countryDialog) {
          els.countryDialog.style.display = 'none';
          els.phoneCountrySelect.setAttribute('aria-expanded', 'false');
        }
      });

      els.countrySearchInput.addEventListener('input', () => {
        renderCountryOptions(els.countrySearchInput.value);
      });

      els.phoneInput.addEventListener('input', () => {
        const cleaned = els.phoneInput.value.replace(/\\D/g, '');
        if (els.phoneInput.value !== cleaned) {
          els.phoneInput.value = cleaned;
        }
        if (cleaned.length > 0 && state.selectedCountry) {
          els.phoneContainer.classList.remove('phone-error');
          els.phoneError.style.display = 'none';
        }
      });

      // Dietary selection
      els.dietaryNo.addEventListener('click', () => {
        state.dietaryChoice = 'No';
        els.dietaryNo.classList.add('selected');
        els.dietaryYes.classList.remove('selected');
        els.dietaryOptionsList.style.display = 'none';
        els.dietaryError.style.display = 'none';
      });

      els.dietaryYes.addEventListener('click', () => {
        state.dietaryChoice = 'Yes';
        els.dietaryYes.classList.add('selected');
        els.dietaryNo.classList.remove('selected');
        els.dietaryOptionsList.style.display = 'grid';
      });

      for (const cb of els.dietaryCheckboxes) {
        cb.addEventListener('change', () => {
          if (els.dietaryCheckboxes.some((c) => c.checked)) {
            els.dietaryError.style.display = 'none';
          }
        });
      }

      // Promo code apply & remove
      els.applyPromoBtn.addEventListener('click', async () => {
        const code = els.promoInput.value;
        const totalJpy = state.booking ? Number(state.booking.totalJpy || 0) : 0;

        const res = await fetch('/api/hybrit/carts/coupon/add', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, totalJpy }),
        });

        const data = await res.json().catch(() => ({}));
        if (res.ok && data.valid) {
          els.promoInput.classList.remove('input-error');
          els.promoError.style.display = 'none';
          els.promoError.textContent = '';

          state.appliedPromo = {
            code: data.code || 'VOUCHER-CODE-TEST',
            discountJpy: Number(data.discountJpy || 500),
          };
          els.appliedPromoCode.textContent = state.appliedPromo.code;
          els.appliedPromoBadge.style.display = 'inline-flex';
          renderSummary();
        } else {
          els.promoInput.classList.add('input-error');
          els.promoError.textContent = data.message || 'This coupon code is not available';
          els.promoError.style.display = 'block';
        }
      });

      els.removePromoBtn.addEventListener('click', async () => {
        await fetch('/api/hybrit/carts/coupon/delete', {
          method: 'DELETE',
        });
        state.appliedPromo = null;
        els.appliedPromoBadge.style.display = 'none';
        els.appliedPromoCode.textContent = '';
        els.promoInput.value = '';
        els.promoInput.classList.remove('input-error');
        els.promoError.style.display = 'none';
        els.promoError.textContent = '';
        renderSummary();
      });

      // Step 1 Continue validation
      els.continueBtn.addEventListener('click', () => {
        let isValid = true;

        // Full name
        if (!els.fullNameInput.value.trim()) {
          els.fullNameInput.classList.add('input-error');
          els.fullNameError.textContent = 'This field is required';
          els.fullNameError.style.display = 'block';
          isValid = false;
        } else {
          els.fullNameInput.classList.remove('input-error');
          els.fullNameError.style.display = 'none';
        }

        // Email
        const emailVal = els.emailInput.value.trim();
        if (!emailVal) {
          els.emailInput.classList.add('input-error');
          els.emailError.textContent = 'This field is required';
          els.emailError.style.display = 'block';
          isValid = false;
        } else if (!EMAIL_PATTERN.test(emailVal)) {
          els.emailInput.classList.add('input-error');
          els.emailError.textContent = 'Please check the email address.';
          els.emailError.style.display = 'block';
          isValid = false;
        } else {
          els.emailInput.classList.remove('input-error');
          els.emailError.style.display = 'none';
        }

        // Gender
        if (!els.genderInput.value.trim()) {
          els.genderInput.classList.add('input-error');
          els.genderError.textContent = 'This field is required';
          els.genderError.style.display = 'block';
          isValid = false;
        } else {
          els.genderInput.classList.remove('input-error');
          els.genderError.style.display = 'none';
        }

        // Phone number
        const phoneDigits = els.phoneInput.value.replace(/\\D/g, '');
        if (!state.selectedCountry || phoneDigits.length === 0) {
          els.phoneContainer.classList.add('phone-error');
          els.phoneError.textContent = 'This field is required';
          els.phoneError.style.display = 'block';
          isValid = false;
        } else {
          els.phoneContainer.classList.remove('phone-error');
          els.phoneError.style.display = 'none';
        }

        // Dietary restrictions
        if (state.dietaryChoice === 'Yes') {
          const hasSelection = els.dietaryCheckboxes.some((cb) => cb.checked);
          if (!hasSelection) {
            els.dietaryError.textContent = 'This field is required';
            els.dietaryError.style.display = 'block';
            isValid = false;
          } else {
            els.dietaryError.style.display = 'none';
          }
        } else {
          els.dietaryError.style.display = 'none';
        }

        if (!isValid) {
          els.warningBanner.style.display = 'block';
          return;
        }

        els.warningBanner.style.display = 'none';
        els.step1.style.display = 'none';
        els.step2.style.display = 'block';
      });

      // Step 2 buttons
      els.backToDetailsBtn.addEventListener('click', () => {
        els.step2.style.display = 'none';
        els.step1.style.display = 'block';
      });

      els.confirmPayBtn.addEventListener('click', () => {
        els.paymentConfirmation.textContent = 'Payment method confirmed.';
        els.paymentConfirmation.style.display = 'block';
      });

      hydrateBooking();
    })();
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  const method = req.method || 'GET';
  const parsedUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const pathname = parsedUrl.pathname;

  // Healthcheck
  if (method === 'GET' && pathname === '/healthz') {
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'GET' && pathname === '/favicon.ico') {
    res.writeHead(204);
    return res.end();
  }

  // Static SVGs
  if (method === 'GET' && pathname === '/static/chevron-left-bg.svg') {
    return sendSvg(res, CHEVRON_LEFT_SVG);
  }
  if (method === 'GET' && pathname === '/static/chevron-right-bg.svg') {
    return sendSvg(res, CHEVRON_RIGHT_SVG);
  }
  if (method === 'GET' && pathname === '/static/cart.svg') {
    return sendSvg(res, CART_SVG);
  }

  // API: Events & time slots
  const eventsMatch = pathname.match(
    /^\/api\/public\/events\/(\d+)\/(\d+)\/(\d+)\/(true|false)\/(\d+)\/(\d+)$/,
  );
  if (method === 'GET' && eventsMatch) {
    const startTs = Number(eventsMatch[2]);
    const endTs = Number(eventsMatch[3]);
    const optionId = Number(eventsMatch[5]);

    if (endTs === 0 && optionId === 0) {
      return sendJson(res, 200, buildMonthAvailabilityEvents(startTs));
    }

    if (endTs > 0 && optionId === 0) {
      return sendJson(res, 200, {
        optionCount: 1,
        options: [{ optionId: 5, name: OPTION_NAME }],
      });
    }

    if (endTs > 0 && optionId > 0) {
      return sendJson(res, 200, {
        optionId,
        timeSlots: ['05:00 PM', '11:30 PM'],
      });
    }
  }

  // API: Add to cart
  if (method === 'POST' && pathname === '/api/hybrit/carts/travel') {
    await readJsonBody(req);
    return sendJson(res, 200, { ok: true });
  }

  // API: Create booking
  if (method === 'POST' && pathname === '/api/hybrit/bookings') {
    const body = await readJsonBody(req);
    const adults = Number.isInteger(Number(body.adults)) ? Number(body.adults) : 2;
    const children = Number.isInteger(Number(body.children)) ? Number(body.children) : 0;
    const infants = Number.isInteger(Number(body.infants)) ? Number(body.infants) : 0;
    const computedJpy =
      adults * UNIT_PRICES_JPY.adult +
      children * UNIT_PRICES_JPY.child +
      infants * UNIT_PRICES_JPY.infant;
    const totalJpy =
      Number.isFinite(Number(body.totalJpy)) && Number(body.totalJpy) > 0
        ? Number(body.totalJpy)
        : computedJpy;

    const uuid = crypto.randomUUID();
    const date =
      body.date && body.date.year && body.date.month && body.date.day
        ? {
            year: Number(body.date.year),
            month: Number(body.date.month),
            day: Number(body.date.day),
          }
        : { ...DEFAULT_BOOKING.date };

    bookings.set(uuid, {
      UUID: uuid,
      experienceId: Number(body.experienceId || 254),
      title: String(body.title || EXPERIENCE_TITLE),
      optionName: String(body.optionName || OPTION_NAME),
      date,
      timeSlot: String(body.timeSlot || '05:00 PM'),
      adults,
      children,
      infants,
      totalJpy,
    });

    return sendJson(res, 200, { UUID: uuid });
  }

  // API: Get booking checkout
  const bookingCheckoutMatch = pathname.match(/^\/api\/hybrit\/bookings\/([^/]+)\/checkout$/);
  if (method === 'GET' && bookingCheckoutMatch) {
    const uuid = decodeURIComponent(bookingCheckoutMatch[1]);
    const stored = bookings.get(uuid);
    return sendJson(res, 200, cloneBooking(stored || DEFAULT_BOOKING));
  }

  // API: Email check
  if (method === 'POST' && pathname === '/api/auth/emailCheck') {
    await readJsonBody(req);
    return sendJson(res, 200, { exists: false });
  }

  // API: Add coupon (stateless)
  if (method === 'POST' && pathname === '/api/hybrit/carts/coupon/add') {
    const body = await readJsonBody(req);
    const normalized = String(body.code || '').trim().toUpperCase();

    if (normalized === 'VOUCHER-CODE-TEST') {
      if (Number(body.totalJpy) < 2000) {
        return sendJson(res, 400, {
          valid: false,
          message: 'Minimum spend of ¥2,000 is required',
        });
      }
      return sendJson(res, 200, {
        valid: true,
        code: 'VOUCHER-CODE-TEST',
        discountJpy: 500,
      });
    }

    return sendJson(res, 400, {
      valid: false,
      message: 'This coupon code is not available',
    });
  }

  // API: Remove coupon (stateless)
  if (method === 'DELETE' && pathname === '/api/hybrit/carts/coupon/delete') {
    return sendJson(res, 200, { valid: true, removed: true });
  }

  // Page 1: Experience detail
  if (method === 'GET' && pathname === '/') {
    res.writeHead(302, { Location: EXPERIENCE_PATH });
    return res.end();
  }
  if (method === 'GET' && pathname.startsWith('/experiences/')) {
    return sendHtml(res, 200, renderExperiencePage());
  }

  // Page 2: Checkout
  if (method === 'GET' && pathname === '/checkout') {
    return sendHtml(res, 200, renderCheckoutPage());
  }

  return sendJson(res, 404, { error: 'Not Found', path: pathname });
});

server.listen(PORT, HOST, () => {
  console.log(`byFood mock replica server listening at http://${HOST}:${PORT}`);
});
