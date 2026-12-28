import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { mockFetch, sent, type Reply } from '../../../test/fetch';
import App from '../../App';

const password = 'fifteen chars ok';

function serve(reply: Reply) {
  return mockFetch((url) => {
    if (url === '/api/auth/me') return { status: 401 };
    if (url === '/api/accounts/register') return reply;
    return undefined;
  });
}

async function fill(confirmation = password) {
  render(<App />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Create Borrower account' }),
  );
  for (const [label, value] of [
    ['Display name', 'Nguyễn An'],
    [/^Username/, 'an_nguyen'],
    ['Email', 'an@example.com'],
    [/^Password/, password],
    ['Confirm password', confirmation],
  ] as const) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
}

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('S11 Borrower registration (UC-06)', () => {
  it('registers without a role and returns to sign in', async () => {
    const fetchMock = serve({ status: 201, body: { username: 'an_nguyen' } });
    await fill();

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Account an_nguyen created.',
    );
    expect(screen.getByRole('heading')).toHaveTextContent('Sign in');
    const [[, init]] = sent(fetchMock, 'POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      displayName: 'Nguyễn An',
      username: 'an_nguyen',
      email: 'an@example.com',
      password,
      passwordConfirmation: password,
    });
  });

  it('stops a mismatched confirmation before sending', async () => {
    const fetchMock = serve({ status: 201 });
    await fill('something different');
    expect(screen.getByRole('alert')).toHaveTextContent('does not match');
    expect(sent(fetchMock, 'POST')).toHaveLength(0);
  });

  it('shows a taken username and keeps the form', async () => {
    serve({ status: 409, body: { message: 'Already in use.' } });
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Already in use.',
    );
    expect(screen.getByLabelText('Email')).toHaveValue('an@example.com');
  });
});
