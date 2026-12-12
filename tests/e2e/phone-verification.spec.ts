import { expect, test, type Page } from '@playwright/test';
import {
  createGroup,
  devSmsCode,
  joinGroup,
  newUser,
  newUserSession,
  randomFutureDate,
  register,
  uniquePhone,
} from './helpers';

/**
 * Set E2E_SCREENSHOT_DIR to keep screenshots of each step, one folder per browser project (not
 * stored in the repository).
 */
const SHOTS = process.env.E2E_SCREENSHOT_DIR;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  const dir = `${SHOTS}/${test.info().project.name}`;
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
}

test('F6: a new traveller must verify a mobile number to join, then returns to the group', async ({
  page,
  browser,
}) => {
  const date = randomFutureDate();
  const title = `E2E Phone check HYD-BLR ${Date.now()}`;
  const organiser = await newUserSession(browser, 'Organiser');
  const groupId = await createGroup(organiser.page, { from: 'HYD', to: 'BLR', date, title });
  await organiser.context.close();

  // A brand-new account: no verified number yet.
  await register(page, newUser('Unverified'), { verifyPhone: false });
  await expect(page.getByText('Verify your mobile number', { exact: true })).toBeVisible();
  await shot(page, '01-dashboard-prompt');

  // The group offers verification instead of the join form.
  await page.goto(`/groups/${groupId}`);
  const panel = page.locator('#join');
  await expect(panel.getByText('Verify your mobile number to join')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Join this group' })).toHaveCount(0);
  await shot(page, '02-group-needs-verification');
  await panel.getByRole('link', { name: 'Verify mobile number' }).click();
  await expect(page).toHaveURL(/\/verify-phone\?next=%2Fgroups%2F/);

  // Step 1: the number. A non-Indian / malformed number gets a plain-English error.
  await page.getByLabel('Mobile number').fill('12345');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText(/Enter a 10-digit Indian mobile number/)).toBeVisible();
  await shot(page, '03-number-error');
  const phone = uniquePhone();
  await page.getByLabel('Mobile number').fill(phone);
  await shot(page, '04-number-step');
  await page.getByRole('button', { name: 'Send code' }).click();

  // Step 2: the code. Only the masked number is shown; resend waits for a real countdown.
  const masked = `+91 ${phone.slice(0, 2)}xxxxxx${phone.slice(-2)}`;
  await expect(page.getByText(masked)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(phone);
  const codeInput = page.getByLabel('6-digit code');
  await expect(codeInput).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(codeInput).toHaveAttribute('inputmode', 'numeric');
  await expect(page.getByRole('button', { name: /^Resend code in \d+ s$/ })).toBeDisabled();
  await shot(page, '05-code-step');

  const code = await devSmsCode(page, phone);
  const wrong = code === '000000' ? '111111' : '000000';
  await codeInput.fill(wrong);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByText(/That code is not correct\. You have 4 tries left\./)).toBeVisible();
  await shot(page, '06-wrong-code');

  await page.getByLabel('6-digit code').fill(code);
  await page.getByRole('button', { name: 'Verify' }).click();

  // Back where they were, now with the join form.
  await expect(page).toHaveURL(new RegExp(`/groups/${groupId}`));
  await expect(panel.getByRole('button', { name: 'Join this group' })).toBeVisible();
  await shot(page, '07-back-on-group');
  await joinGroup(page, 1);

  // The profile shows the number masked, marked verified.
  await page.goto('/dashboard/profile');
  await expect(page.getByText(masked)).toBeVisible();
  await expect(page.getByText('Verified', { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(phone);
  await shot(page, '08-profile-verified');
  await page.goto('/dashboard');
  await expect(page.getByText('Verify your mobile number', { exact: true })).toHaveCount(0);
});
