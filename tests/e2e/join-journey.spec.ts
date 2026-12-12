import { expect, test } from '@playwright/test';
import {
  createGroup,
  joinGroup,
  newUserSession,
  pickCity,
  randomFutureDate,
  register,
  newUser,
} from './helpers';

test('a new traveller registers, finds a BLR→DEL group, joins it and sees it on the dashboard', async ({
  page,
  browser,
}) => {
  const title = `E2E Diwali BLR-DEL ${Date.now()}`;

  // Someone already started a group for this route and date.
  const organiser = await newUserSession(browser, 'Organiser');
  const trip = { from: 'BLR', to: 'DEL', date: randomFutureDate(), title };
  await createGroup(organiser.page, trip);
  const date = trip.date; // the date the group was really created on
  await organiser.context.close();

  // A new traveller registers.
  await register(page, newUser('Traveller'));

  // Searches from the landing page.
  await page.goto('/');
  await pickCity(page, 'From', 'BLR');
  await pickCity(page, 'To', 'DEL');
  await page.getByLabel('Travel date').fill(date);
  await page.getByRole('button', { name: 'Find My Travel Group' }).click();
  await expect(page).toHaveURL(/\/search\?.*from=BLR.*to=DEL/);
  await expect(page.getByRole('status').filter({ hasText: /group/i }).first()).toBeVisible();

  // Opens the group and joins with two seats.
  const card = page.getByRole('article').filter({ hasText: title });
  await expect(card).toBeVisible();
  await card.getByRole('link', { name: title }).click();
  await expect(page.getByText(/1 of \d+ travellers/).first()).toBeVisible();
  await joinGroup(page, 2);

  // The seat count reflects the join.
  await expect(page.getByText(/3 of \d+ travellers/).first()).toBeVisible();

  // The dashboard lists the group.
  await page.goto('/dashboard');
  await expect(page.getByText(title).first()).toBeVisible();
});
