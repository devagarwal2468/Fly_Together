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
  // The group has 2 of 10 seats: the minimum must be lowered before it can move on.
  await expect(
    admin.getByRole('button', { name: 'Move to Minimum Group Size Reached' }),
  ).toBeDisabled();
  await admin.getByLabel('Minimum group size').fill('2');
  await admin.getByRole('button', { name: 'Save group details' }).click();
  // With the minimum met, the groups service advances the stage itself.
  await expect(admin.getByText('Current step: Minimum Group Size Reached').first()).toBeAttached();
  await adminMoveTo(admin, 'Requesting Airline Quotes');
  await admin.getByRole('textbox', { name: 'Airline', exact: true }).fill('Example Air');
  await admin.getByRole('textbox', { name: 'Fare per seat (₹)', exact: true }).fill('6480');
  await admin
    .getByRole('textbox', { name: 'Valid until', exact: true })
    .fill(`${futureDate(5)}T14:00`);
  await admin.getByRole('button', { name: 'Publish quote' }).click();
  // A review step shows the fare and validity before members are notified.
  await admin.getByRole('dialog').getByRole('button', { name: 'Publish quote' }).click();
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
  await expect(
    member.page.getByText('You confirmed').filter({ visible: true }).first(),
  ).toBeVisible();

  await member.context.close();
});
