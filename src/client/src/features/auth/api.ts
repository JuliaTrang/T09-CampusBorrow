export type Role = 'BORROWER' | 'RESOURCE_MANAGER' | 'ADMIN';

export interface Account {
  id: string;
  username: string;
  displayName: string;
  role: Role;
}

export async function currentAccount(): Promise<Account | null> {
  const response = await fetch('/api/auth/me');
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as Account;
}

const RETRY = 'Sign-in could not be completed. Try again.';

export async function signIn(
  identifier: string,
  password: string,
): Promise<Account> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  }).catch(() => {
    throw new Error(RETRY);
  });
  if (response.status === 400 || response.status === 401) {
    throw new Error(((await response.json()) as { message: string }).message);
  }
  if (!response.ok) throw new Error(RETRY);
  return (await response.json()) as Account;
}

// Creates a Borrower account; the server refuses any other role (UC-06).
export async function register(input: {
  displayName: string;
  username: string;
  email: string;
  password: string;
  passwordConfirmation: string;
}): Promise<Account> {
  const retry = 'The account could not be created. Try again.';
  const response = await fetch('/api/accounts/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }).catch(() => {
    throw new Error(retry);
  });
  if (response.status === 400 || response.status === 409) {
    throw new Error(((await response.json()) as { message: string }).message);
  }
  if (!response.ok) throw new Error(retry);
  return (await response.json()) as Account;
}

// False when the server did not confirm that the token was revoked (S01-06).
export async function signOut(): Promise<boolean> {
  const response = await fetch('/api/auth/logout', { method: 'POST' }).catch(
    () => null,
  );
  return response?.status === 204 || response?.status === 401;
}
