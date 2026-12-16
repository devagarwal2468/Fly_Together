import { expect, test } from '@playwright/test';

/**
 * The search journey added for states and filters: choose a whole state as the destination,
 * explore its cities, open one, then narrow the flights with the filter panel and the date strip.
 * Schedule data only: nothing here spends a live price search beyond the results page's own.
 */
test('a traveller explores Bihar from Delhi, opens Patna and filters the flights', async ({
  page,
}) => {
  await page.goto('/');
  const to = page.getByRole('combobox', { name: 'To', exact: true });
  await to.fill('bihar');
  await expect(page.getByRole('option', { name: /Bihar.*State/ })).toBeVisible();
  await to.press('Enter');
  const from = page.getByRole('combobox', { name: 'From', exact: true });
  await from.fill('delhi');
  await expect(page.getByRole('option').first()).toBeVisible();
  await from.press('Enter');
  await page
    .getByRole('button', { name: /Search|Explore/ })
    .first()
    .click();

  await expect(page).toHaveURL(/\/explore\?.*to=IN-BR/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Delhi to Bihar/);
  const patna = page.getByRole('link', { name: /Patna.*direct flight/ });
  await expect(patna).toBeVisible();
  await patna.click();

  await expect(page).toHaveURL(/\/search\?.*to=PAT/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Patna/);
  await expect(page.getByRole('navigation', { name: 'Change the travel date' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Sort flights' })).toBeVisible();

  // Filters: the column on desktop, a drawer on narrow screens.
  const filters = page.getByRole('complementary', { name: 'Filters' });
  const desktop = await filters.isVisible();
  if (!desktop) await page.locator('summary', { hasText: 'Filters' }).click();
  const panel = desktop ? filters : page.locator('details[open]');
  await panel.getByRole('link', { name: /^Direct/ }).click();
  await expect(page).toHaveURL(/stops=0/);
  await expect(page.getByText(/stop · /)).toHaveCount(0);

  // Another day from the strip changes the date and keeps the filter.
  const before = new URL(page.url()).searchParams.get('date');
  const strip = page.getByRole('navigation', { name: 'Change the travel date' });
  await strip.locator('li a:not([aria-current]):visible').last().click();
  await expect(page).not.toHaveURL(new RegExp(`date=${before}`));
  await expect(page).toHaveURL(/stops=0/);
});
