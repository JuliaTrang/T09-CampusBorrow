import { expect, test, type Locator } from '@playwright/test';
import { borrowerCredentials, MISSING_BORROWER, signIn } from './accounts.ts';

// Waits for the "N of M items" counter and returns M, the visible equipment total.
async function totalItems(count: Locator): Promise<number> {
  await expect(count).toHaveText(/^\d+ of \d+ items$/);
  return Number(/of (\d+) items/.exec((await count.textContent())!)![1]);
}

// UC-07 Browse and search resources (S03 Catalogue, equipment part).
// Read only: the request form is opened but never submitted.
test.describe('3.5 web system tests: UC-07 Browse and search resources', () => {
  test.beforeEach(async ({ page }) => {
    const borrower = borrowerCredentials();
    test.skip(!borrower, MISSING_BORROWER);
    await signIn(page, borrower!);
  });

  test('3.5-W3 / TC-24, TC-25 / UC-07 main: a Borrower searches the catalogue and opens an item with separate status and usage', async ({
    page,
  }) => {
    // Steps 1-3: the catalogue lists the visible equipment.
    const catalogue = page.getByRole('region', { name: 'Equipment catalogue' });
    const count = catalogue.getByRole('status');
    const total = await totalItems(count);
    expect(total).toBeGreaterThan(0);
    await expect(count).toHaveText(`${total} of ${total} items`);

    const list = page.getByRole('region', { name: 'Equipment list' });
    const rows = list.locator('tbody').getByRole('row');
    await expect(rows).toHaveCount(total);

    // Pick an item that accepts requests and search for part of its code.
    const open = page.getByRole('button', {
      name: 'View equipment and request',
    });
    const row = rows
      .filter({ has: open.and(page.locator(':enabled')) })
      .first();
    await expect(row).toBeVisible();
    const code = (await row.locator('.resource-code').textContent())!.trim();
    const partial = code.slice(0, Math.max(3, code.length - 1)).toLowerCase();

    await catalogue.getByLabel('Search code or name').fill(partial);
    await expect(count).toHaveText(new RegExp(`^\\d+ of ${total} items$`));
    const shown = await rows.count();
    expect(shown).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < shown; i++) {
      await expect(rows.nth(i)).toContainText(partial, { ignoreCase: true });
    }

    // Steps 4-5: open the result; status and usage are separate properties.
    const result = rows.filter({ hasText: code });
    await expect(result.getByRole('cell').nth(2)).toHaveText(
      /In service|Out of service/,
    );
    await result
      .getByRole('button', { name: 'View equipment and request' })
      .click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Request equipment' }),
    ).toBeVisible();
    const selected = page.getByRole('complementary', {
      name: 'Selected equipment',
    });
    await expect(selected.getByRole('heading', { level: 3 })).toContainText(
      code,
    );
    await expect(selected.getByRole('term')).toHaveText([
      'Operational status',
      'Equipment usage',
      'Collection location',
    ]);
    await expect(selected.getByRole('definition').nth(0)).toHaveText(
      'In service',
    );
    await expect(selected.getByRole('definition').nth(1)).toHaveText(
      /Not reserved|Reserved or on loan/,
    );

    // Leave without submitting, so nothing is written.
    await page.getByRole('button', { name: 'Back to catalogue' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Resource catalogue' }),
    ).toBeVisible();
  });

  test('3.5-W4 / TC-24 / UC-07 exception E1: a search with no match shows the empty result', async ({
    page,
  }) => {
    const catalogue = page.getByRole('region', { name: 'Equipment catalogue' });
    const count = catalogue.getByRole('status');
    const total = await totalItems(count);

    await catalogue
      .getByLabel('Search code or name')
      .fill(`zz-no-match-${Date.now().toString(36)}`);

    await expect(
      catalogue.getByText('No equipment matches your filters.'),
    ).toBeVisible();
    await expect(count).toHaveText(`0 of ${total} items`);
    await expect(
      page.getByRole('region', { name: 'Equipment list' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'View equipment and request' }),
    ).toHaveCount(0);
  });
});
