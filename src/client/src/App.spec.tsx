import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { mockFetch } from '../test/fetch';
import App from './App';

const scrollIntoView = jest.fn();

beforeEach(() => {
  // jsdom does not implement scrollIntoView.
  Element.prototype.scrollIntoView = scrollIntoView;
  scrollIntoView.mockClear();
  mockFetch((url) => {
    if (url === '/api/auth/me') {
      return {
        status: 200,
        body: {
          id: 'u1',
          username: 'manager1',
          displayName: 'manager1',
          role: 'RESOURCE_MANAGER',
        },
      };
    }
    if (url === '/api/equipment-requests') return { status: 200, body: [] };
    if (url === '/api/history?page=1') {
      return {
        status: 200,
        body: { items: [], page: 1, pageSize: 20, total: 0 },
      };
    }
    return undefined;
  });
});

afterEach(cleanup);

describe('Navigation on narrow screens', () => {
  it('scrolls the active link into view when it changes', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Equipment requests' });
    scrollIntoView.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Request history' }));

    const active = screen.getByRole('button', { name: 'Request history' });
    expect(active).toHaveAttribute('aria-current', 'page');
    expect(scrollIntoView).toHaveBeenCalledWith({
      block: 'nearest',
      inline: 'center',
    });
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(active);
  });

  it('does not fail where scrollIntoView is missing', async () => {
    // @ts-expect-error simulate an environment without the method
    delete Element.prototype.scrollIntoView;
    render(<App />);
    await screen.findByRole('heading', { name: 'Equipment requests' });

    fireEvent.click(screen.getByRole('button', { name: 'Catalogue' }));

    expect(screen.getByRole('button', { name: 'Catalogue' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
