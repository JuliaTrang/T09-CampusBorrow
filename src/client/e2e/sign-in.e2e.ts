import { expect, test } from '@playwright/test';
import { borrowerCredentials, MISSING_BORROWER, signIn } from './accounts.ts';

// UC-01 Sign in (S01), main flow and exception flow E1.
test.describe('3.5 web system tests: UC-01 Sign in', () => {
  test('3.5-W1 / TC-01 / UC-01 main: a Borrower signs in and sees the Borrower home and own requests', async ({
    page,
  }) => {
    const borrower = borrowerCredentials();
    test.skip(!borrower, MISSING_BORROWER);

    await signIn(page, borrower!);

    // Step 4: the role-appropriate view opens (Borrower lands on the catalogue).
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav.getByRole('button')).toHaveText([
      /Catalogue/,
      /Room schedule/,
      /My requests/,
    ]);
    await expect(
      nav.getByRole('button', { name: 'Catalogue' }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Resource catalogue' }),
    ).toBeVisible();
    await expect(page.locator('.account-info')).toContainText('Borrower');

    // The session is valid for protected calls.
    const me = await page.request.get('/api/auth/me');
    expect(me.status()).toBe(200);
    expect(await me.json()).toMatchObject({
      username: borrower!.username,
      role: 'BORROWER',
    });

    // The Borrower can open their own requests (read only).
    await nav.getByRole('button', { name: 'My requests' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'My requests' }),
    ).toBeVisible();
    await expect(
      page.getByRole('group', { name: 'Request type' }),
    ).toBeVisible();
  });

  test('3.5-W2 / TC-03 / UC-01 exception E1: an unknown username gets the generic error and stays on Sign in', async ({
    page,
  }) => {
    // A username that matches no account, so no real account is touched.
    const unknown = `e2e_nouser_${Date.now().toString(36)}`;

    await page.goto('/');
    await page.getByLabel('Username or email').fill(unknown);
    await page.getByLabel('Password').fill('not-a-real-password-e2e');
    await page.getByRole('button', { name: 'Sign in' }).click();

    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Unable to sign in');
    await expect(alert).toContainText(
      'Unable to sign in. Check your username or email and password.',
    );

    // Still on S01: the form stays, the password is cleared, no menu appears.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sign in' }),
    ).toBeVisible();
    await expect(page.getByLabel('Username or email')).toHaveValue(unknown);
    await expect(page.getByLabel('Password')).toHaveValue('');
    await expect(
      page.getByRole('navigation', { name: 'Main navigation' }),
    ).toHaveCount(0);

    // No session was issued.
    const me = await page.request.get('/api/auth/me');
    expect(me.status()).toBe(401);
  });
});
