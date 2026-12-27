import { expect, type Locator, type Page } from '@playwright/test';

export interface Credentials {
  username: string;
  password: string;
}

// Credentials come from the environment only; they are never stored in the repo.
export function borrowerCredentials(): Credentials | undefined {
  const username = process.env.E2E_BORROWER_USERNAME;
  const password = process.env.E2E_BORROWER_PASSWORD;
  return username && password ? { username, password } : undefined;
}

export const MISSING_BORROWER =
  'Set E2E_BORROWER_USERNAME and E2E_BORROWER_PASSWORD to run this test.';

// locator.fill() puts the value in the step title ('Fill "..."'), which the HTML
// report keeps. An evaluate step is titled "Evaluate" only, so the password is set
// through the native value setter plus an input event, which React handles like
// typing.
async function fillSecret(field: Locator, value: string) {
  await field.click();
  await field.evaluate((input: HTMLInputElement, text) => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!;
    setter.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

// S01 Sign in. Signing in writes nothing on the server (stateless session token).
// The tests do not sign out: logout stores a revoked-token row, and the browser
// context, with its session cookie, is discarded after each test anyway.
export async function signIn(page: Page, { username, password }: Credentials) {
  await page.goto('/');
  await page.getByLabel('Username or email').fill(username);
  await fillSecret(page.getByLabel('Password'), password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByRole('navigation', { name: 'Main navigation' }),
  ).toBeVisible();
}
