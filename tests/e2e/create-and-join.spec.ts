import { expect, test } from '@playwright/test';
import { createGroup, joinGroup, newUserSession, randomFutureDate } from './helpers';

test('a group created by one user can be found and joined by another', async ({ browser }) => {
  const date = randomFutureDate();
  const title = `E2E Chhath DEL-PAT ${Date.now()}`;

  const creator = await newUserSession(browser, 'Creator');
  const groupId = await createGroup(creator.page, {
    from: 'DEL',
    to: 'PAT',
    date,
    title,
    seats: 2,
  });
  await expect(creator.page.getByText(/2 of \d+ travellers/).first()).toBeVisible();

  const joiner = await newUserSession(browser, 'Joiner');
  await joiner.page.goto(`/search?from=DEL&to=PAT&date=${date}&seats=1&tolerance=0`);
  const card = joiner.page.getByRole('article').filter({ hasText: title });
  await expect(card).toBeVisible();
  const mainNav = joiner.page.getByRole('navigation', { name: 'Main', includeHidden: true });
  const phone = test.info().project.name.startsWith('mobile');
  // Phones: the bottom nav shows on search and gives way to the group's own action bar.
  if (phone) await expect(mainNav).toBeVisible();
  await card.getByRole('link', { name: 'Join group' }).click();
  await expect(joiner.page).toHaveURL(new RegExp(`/groups/${groupId}`));
  await expect(mainNav).toBeHidden();
  await joinGroup(joiner.page, 1);
  await expect(joiner.page.getByText(/3 of \d+ travellers/).first()).toBeVisible();

  // The creator sees the new member after a reload.
  await creator.page.reload();
  await expect(creator.page.getByText(/3 of \d+ travellers/).first()).toBeVisible();

  await creator.context.close();
  await joiner.context.close();
});
