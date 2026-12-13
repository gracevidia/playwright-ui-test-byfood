# AGENTS.md

Instructions for AI coding agents working in `playwright-ui-test-byfood`.

This project is an end-to-end UI test suite built with **TypeScript** and **Playwright Test** (`@playwright/test` ^1.66.0). All guidelines below follow the official [Playwright Documentation & Guides](https://playwright.dev/docs/intro) and [Conventional Commits (qoomon)](https://gist.github.com/qoomon/5dfcdf8eec66a051ecd85625518cfd13).

---

## 1. Project Overview & Structure

- `playwright.config.ts` — Playwright Test configuration:
  - `testDir: './tests'`
  - `fullyParallel: true`
  - `forbidOnly: !!process.env.CI`
  - `retries: process.env.CI ? 2 : 0`
  - `workers: process.env.CI ? 1 : undefined`
  - `reporter: 'html'`
  - `use.trace: 'on-first-retry'`
  - Browser projects: `chromium` (`Desktop Chrome`), `firefox` (`Desktop Firefox`), `webkit` (`Desktop Safari`)
- `tests/` — Test specs (`*.spec.ts`). Keep supporting abstractions neatly organized as the suite grows (e.g., `tests/pages/` for Page Object Models, `tests/fixtures/` for custom fixtures, `tests/utils/` for helpers, `specs/` for Markdown test plans).
- `playwright/.auth/` — Gitignored directory for reusable authentication `storageState` files.
- `.github/workflows/playwright.yml` — CI workflow (`npm ci`, `npx playwright install --with-deps`, `npx playwright test`, uploads `playwright-report/`).
- `package.json` — CommonJS TypeScript setup (`@playwright/test`, `@types/node`).

---

## 2. Commands (Running, Debugging & Tracing)

> **Non-interactive / Agent rule:** Prefix test runs with `PLAYWRIGHT_HTML_OPEN=never` so Playwright does not hang trying to start the local HTML report viewer after failures.

```bash
# Run the full test suite (headless across all configured projects)
PLAYWRIGHT_HTML_OPEN=never npx playwright test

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
