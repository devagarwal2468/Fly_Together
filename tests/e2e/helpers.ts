import { expect, type Browser, type Locator, type Page } from '@playwright/test';

export const PASSWORD = 'correct horse battery staple 42';

export const ADMIN = {
  email: process.env.ADMIN_EMAIL ?? 'admin@flytogether.local',
  password: process.env.ADMIN_PASSWORD ?? 'ops console dev only 2027',
};

let counter = 0;
export function uniqueEmail(prefix = 'e2e'): string {
  counter += 1;
  return `${prefix}-${Date.now()}-${counter}@example.test`;
}

/** A travel date `days` from today, YYYY-MM-DD in IST. */
export function futureDate(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}

/** Random date far enough ahead that parallel runs rarely collide on route + date. */
export function randomFutureDate(): string {
  return futureDate(30 + Math.floor(Math.random() * 280));
}

export interface TestUser {
  name: string;
  email: string;
  password: string;
}

export function newUser(firstName: string): TestUser {
  return {
    name: `${firstName} Tester`,
    email: uniqueEmail(firstName.toLowerCase()),
    password: PASSWORD,
  };
}

/** Identity's development-only SMS outbox (loopback only; never routed by the gateway). */
const IDENTITY_URL = process.env.E2E_IDENTITY_URL ?? 'http://127.0.0.1:4001';

let phoneCounter = 0;
/** A fresh 10-digit Indian mobile number for this run (starts with 9). */
export function uniquePhone(): string {
  phoneCounter += 1;
  return `9${String(Date.now()).slice(-6)}${String(phoneCounter % 1000).padStart(3, '0')}`;
}

/** The last code the log-only SMS adapter "sent" to `phone` (10 digits). */
export async function devSmsCode(page: Page, phone: string): Promise<string> {
  const res = await page.request.get(
    `${IDENTITY_URL}/dev/sms-outbox/latest?phone=${encodeURIComponent(`+91${phone}`)}`,
  );
  expect(res.status(), 'dev SMS outbox').toBe(200);
  return ((await res.json()) as { code: string }).code;
}

/**
 * F6: verifies a mobile number through the real UI (number → code from the dev outbox → verify)
 * and checks that the person lands back on `next`.
 */
export async function verifyPhone(
  page: Page,
  opts: { next?: string; phone?: string } = {},
): Promise<string> {
  const phone = opts.phone ?? uniquePhone();
  const next = opts.next ?? '/dashboard';
  await page.goto(`/verify-phone?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('6-digit code')).toBeVisible();
  await page.getByLabel('6-digit code').fill(await devSmsCode(page, phone));
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page).toHaveURL((url) => url.pathname === next.split(/[?#]/)[0]);
  return phone;
}

/** Registers through the UI; by default also verifies a phone (needed to create or join, F6). */
export async function register(
  page: Page,
  user: TestUser,
  opts: { verifyPhone?: boolean } = {},
): Promise<void> {
  await page.goto('/register');
  await page.getByLabel('Full name').fill(user.name);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page
    .getByRole('checkbox', { name: /^I agree to the Terms of use and Privacy policy/ })
    .check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  if (opts.verifyPhone !== false) await verifyPhone(page);
}

export async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

export async function loginAsAdmin(page: Page): Promise<void> {
  await login(page, ADMIN.email, ADMIN.password);
  await expect(page).toHaveURL(/\/admin/);
}

/** A signed-in user in its own browser context (separate cookies). */
export async function newUserSession(browser: Browser, firstName: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const user = newUser(firstName);
  await register(page, user);
  return { context, page, user };
}

/** Types an IATA code into an APG combobox and picks the first suggestion. */
export async function pickCity(scope: Page | Locator, label: string, code: string): Promise<void> {
  // exact: the home page also has a "Flying from" picker, which a loose "From" would match.
  const box = scope.getByRole('combobox', { name: label, exact: true });
  await box.click();
  await box.fill(code);
  await expect(scope.getByRole('option').first()).toContainText(code);
  await box.press('Enter');
}

export interface NewGroup {
  from: string;
  to: string;
  date: string;
  title: string;
  seats?: number;
  maxFareRupees?: string;
}

/**
 * Fills /groups/new and returns the new group's id from the redirect URL. All browser projects in
 * a run share one database and many tests use the same routes, so a random date can collide with
 * an earlier group (MATCHING_GROUP_EXISTS). Then it picks a fresh date and tries again, and writes
 * the date it actually used back to `g.date`.
 */
export async function createGroup(page: Page, g: NewGroup): Promise<string> {
  await page.goto('/groups/new');
  await pickCity(page, 'From', g.from);
  await pickCity(page, 'To', g.to);
  await page.getByLabel('Travel date').fill(g.date);
  const seats = page.getByRole('group', { name: 'Seats' });
  for (let i = 1; i < (g.seats ?? 1); i++)
    await seats.getByRole('button', { name: /^Add one/ }).click();
  await page.getByLabel('Most you would pay per seat (₹)').fill(g.maxFareRupees ?? '9000');
  await page.getByLabel('Mobile number').fill('9876543210');
  await page.getByLabel('Group name').fill(g.title);
  const created = /\/groups\/(?!new)[^/?#]+(\?created=1)?$/;
  const taken = page.getByRole('alert').filter({ hasText: /already exists/ });
  for (let attempt = 1; ; attempt++) {
    await page.getByRole('button', { name: 'Create group' }).click();
    const outcome = await Promise.race([
      page.waitForURL(created).then(
        () => 'created' as const,
        () => 'timeout' as const,
      ),
      taken.waitFor({ state: 'visible' }).then(
        () => 'taken' as const,
        () => 'timeout' as const,
      ),
    ]);
    if (outcome === 'created' || outcome === 'timeout' || attempt >= 5) break;
    g.date = randomFutureDate();
    await page.getByLabel('Travel date').fill(g.date);
  }
  await expect(page).toHaveURL(created);
  return new URL(page.url()).pathname.split('/').pop()!;
}

/** Joins the group open on `page` with `seats` seats via the #join section. */
export async function joinGroup(page: Page, seats = 1): Promise<void> {
  const join = page.locator('#join');
  const stepper = join.getByRole('group', { name: 'Seats' });
  for (let i = 1; i < seats; i++) await stepper.getByRole('button', { name: /^Add one/ }).click();
  await join.getByRole('button', { name: 'Join this group' }).click();
  await expect(page.getByText("You're in").filter({ visible: true }).first()).toBeVisible();
}

/** Clicks an admin status button and confirms the dialog if one opens. */
export async function adminMoveTo(page: Page, stageLabel: string | RegExp): Promise<void> {
  const name = typeof stageLabel === 'string' ? `Move to ${stageLabel}` : stageLabel;
  await page.getByRole('button', { name }).click();
  const dialog = page.getByRole('dialog');
  const opened = await dialog
    .waitFor({ state: 'visible', timeout: 1_500 })
    .then(() => true)
    .catch(() => false);
  if (opened) {
    await dialog.getByRole('button', { name: /^(Yes|Confirm|Move)/ }).click();
  }
}

/** Reads the integer shown in an admin stat tile next to its label. */
export async function statValue(page: Page, label: string): Promise<number> {
  const tile = page.getByText(label, { exact: true }).first().locator('xpath=..');
  const text = (await tile.innerText()).replace(label, '');
  const match = text.replace(/,/g, '').match(/\d+/);
  if (!match) throw new Error(`No number in stat tile "${label}": ${text}`);
  return Number(match[0]);
}
