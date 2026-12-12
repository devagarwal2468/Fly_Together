import { expect, test } from '@playwright/test';
import {
  adminMoveTo,
  createGroup,
  loginAsAdmin,
  newUserSession,
  randomFutureDate,
  statValue,
} from './helpers';

test('an admin status change is reflected in the analytics overview', async ({ browser }) => {
  const title = `E2E Eid LKO-BOM ${Date.now()}`;
  const owner = await newUserSession(browser, 'Owner');
  const groupId = await createGroup(owner.page, {
    from: 'LKO',
    to: 'BOM',
    date: randomFutureDate(),
    title,
  });
  await owner.context.close();

  const context = await browser.newContext();
  const admin = await context.newPage();
  await loginAsAdmin(admin);

  await admin.goto('/admin');
  const activeBefore = await statValue(admin, 'Active groups');
  expect(activeBefore).toBeGreaterThanOrEqual(1);

  // The group is listed in the admin table and can be opened by its title.
  await admin.goto('/admin/groups');
  await admin.getByRole('link', { name: title }).click();
  await expect(admin).toHaveURL(new RegExp(`/admin/groups/${groupId}`));

  // Cancelling the group removes it from the active count.
  await adminMoveTo(admin, /^(Move to Cancelled|Cancel group…?)$/);
  await expect(admin.getByText(/Closed|Cancelled/).first()).toBeVisible();

  await admin.goto('/admin');
  await expect.poll(() => statValue(admin, 'Active groups')).toBe(activeBefore - 1);

  await context.close();
});
