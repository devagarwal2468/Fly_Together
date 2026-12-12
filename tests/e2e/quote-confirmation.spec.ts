import { expect, test } from '@playwright/test';
import {
  adminMoveTo,
  createGroup,
  futureDate,
  loginAsAdmin,
  newUserSession,
  randomFutureDate,
} from './helpers';

test('admin publishes a quote; the member is notified and confirms with names as on ID', async ({
  browser,
}) => {
  const title = `E2E Pongal MAA-CCU ${Date.now()}`;
  const member = await newUserSession(browser, 'Member');
  const groupId = await createGroup(member.page, {
    from: 'MAA',
    to: 'CCU',
    date: randomFutureDate(),
    title,
    seats: 2,
  });

  // Admin moves the group forward and enters the airline's quote.
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await loginAsAdmin(admin);
  await admin.goto(`/admin/groups/${groupId}`);
  await adminMoveTo(admin, 'Minimum Group Size Reached');
  await adminMoveTo(admin, 'Requesting Airline Quotes');
  await admin.getByLabel('Airline').fill('Example Air');
  await admin.getByLabel('Fare per seat (₹)').fill('6480');
  await admin.getByLabel('Valid until').fill(`${futureDate(5)}T14:00`);
  await admin.getByRole('button', { name: 'Publish quote' }).click();
  await expect(admin.getByText('Example Air').first()).toBeVisible();
  await adminContext.close();

  // The member sees a notification about the quote.
  await member.page.goto('/dashboard/notifications');
  await expect(
    member.page.getByRole('listitem').filter({ hasText: /quote/i }).first(),
  ).toBeVisible();

  // And confirms both seats with names exactly as on ID.
  await member.page.goto(`/groups/${groupId}`);
  await member.page
    .getByLabel('Passenger 1 full name (as on government ID)')
    .fill('Asha Rani Verma');
  await member.page
    .getByLabel('Passenger 2 full name (as on government ID)')
    .fill('Ravi Kumar Verma');
  const attest = member.page.getByRole('checkbox', {
    name: "The names above exactly match each traveller's government photo ID",
  });
  await expect(attest).not.toBeChecked();
  await attest.check();
  await member.page.getByRole('button', { name: 'Confirm my seats' }).click();
  await expect(member.page.getByText('You confirmed').first()).toBeVisible();

  await member.context.close();
});
