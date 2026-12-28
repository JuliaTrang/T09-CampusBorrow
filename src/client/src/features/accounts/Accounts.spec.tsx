import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { mockFetch, sent } from '../../../test/fetch';
import { Accounts } from './Accounts';
import type { ManagedAccount } from './api';

const own: ManagedAccount = {
  id: 'a1',
  username: 'admin_a',
  email: 'admin@example.com',
  displayName: 'Admin A',
  role: 'ADMIN',
  status: 'ACTIVE',
  createdAt: '2030-01-01T00:00:00.000Z',
};
const other: ManagedAccount = {
  ...own,
  id: 'b1',
  username: 'borrower_b',
  displayName: 'Borrower B',
  role: 'BORROWER',
};

const serve = () =>
  mockFetch((url, init) => {
    if (url === '/api/accounts' && !init?.method) {
      return { status: 200, body: [own, other] };
    }
    return { status: 201, body: { ...other, username: 'new_c' } };
  });

const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('S13 Accounts', () => {
  it('offers no status or password action on the own account (FR-09-07)', async () => {
    serve();
    render(<Accounts ownId="a1" />);
    expect(await screen.findByText(/This is your account/)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Deactivate account' }),
    ).toBeNull();
  });

  it('deactivates another account after confirmation', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    const fetchMock = serve();
    render(<Accounts ownId="a1" />);
    await screen.findByText(/This is your account/);
    click(/Borrower B/);
    click('Deactivate account');
    expect(sent(fetchMock, 'POST')).toHaveLength(0);

    confirm.mockReturnValue(true);
    click('Deactivate account');
    expect(await screen.findByRole('status')).toHaveTextContent('Deactivated');
    const [[url, init]] = sent(fetchMock, 'POST');
    expect(url).toBe('/api/accounts/b1/status');
    expect(init?.body).toBe('{"status":"INACTIVE"}');
  });

  it('needs the identity check before a password reset (BR-09)', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    const fetchMock = serve();
    render(<Accounts ownId="a1" />);
    await screen.findByText(/This is your account/);
    click(/Borrower B/);
    fireEvent.change(screen.getByLabelText(/New password/), {
      target: { value: 'a brand new passphrase' },
    });
    expect(
      screen.getByRole('button', { name: 'Reset password' }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    click('Reset password');
    expect(await screen.findByRole('status')).toHaveTextContent('Reset');
    expect(screen.getByLabelText(/New password/)).toHaveValue('');
    expect(sent(fetchMock, 'POST')[0][1]?.body).toContain(
      '"identityVerified":true',
    );
  });

  it('creates an account with one role', async () => {
    const fetchMock = serve();
    render(<Accounts ownId="a1" />);
    await screen.findByText(/This is your account/);
    click('New account');
    fireEvent.change(screen.getByLabelText('Role'), {
      target: { value: 'RESOURCE_MANAGER' },
    });
    fireEvent.submit(screen.getByRole('form', { name: 'Create account' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Created account new_c.',
    );
    expect(sent(fetchMock, 'POST')[0][1]?.body).toContain(
      '"role":"RESOURCE_MANAGER"',
    );
  });
});
