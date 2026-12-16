import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { mockFetch, sent } from '../../../test/fetch';
import type { EquipmentRequest } from './api';
import { StaffEquipmentRequests } from './StaffEquipmentRequests';

const pending: EquipmentRequest = {
  id: '28a5b6e6-78e9-427a-8df1-94a69d25743e',
  status: 'PENDING',
  version: 3,
  purpose: 'Photography club workshop',
  proposedPickupAt: '2030-01-10T02:00:00.000Z',
  confirmedPickupAt: null,
  returnDueAt: '2030-01-11T11:00:00.000Z',
  collectBefore: null,
  decisionReason: null,
  borrower: 'borrower2',
  item: { code: 'EQ-002', name: 'Camera Canon' },
  itemStatus: 'IN_SERVICE',
  itemOccupancy: null,
};

function serve(
  decision: { status: number; body: unknown } = { status: 201, body: pending },
) {
  return mockFetch((url, init) => {
    if (url === '/api/equipment-requests' && !init?.method) {
      return { status: 200, body: [pending] };
    }
    if (url.endsWith('/decision')) return decision;
    return undefined;
  });
}

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('S05 decision panel', () => {
  it('renders the queue separator and rejection hint punctuation', async () => {
    serve();
    render(<StaffEquipmentRequests role="RESOURCE_MANAGER" />);

    expect(
      await screen.findByRole('button', { name: /EQ-002 · Camera Canon/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Enter 1–500 characters/)).toBeInTheDocument();
  });

  it('sends the version the reviewer saw (expectedVersion)', async () => {
    const fetchMock = serve();
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<StaffEquipmentRequests role="RESOURCE_MANAGER" />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Approve and reserve' }),
    );

    await screen.findByText(/Approved 28a5…743e/);
    const [[url, init]] = sent(fetchMock, 'POST');
    expect(url).toBe(`/api/equipment-requests/${pending.id}/decision`);
    expect(JSON.parse(String(init?.body))).toMatchObject({
      decision: 'APPROVE',
      expectedVersion: 3,
    });
  });

  it('refuses a blank rejection reason without calling the server', async () => {
    const fetchMock = serve();
    const confirm = jest.spyOn(window, 'confirm');
    render(<StaffEquipmentRequests role="RESOURCE_MANAGER" />);

    fireEvent.change(
      await screen.findByPlaceholderText('Explain why the request is rejected'),
      { target: { value: '   ' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a rejection reason of 1–500 characters.',
    );
    expect(confirm).not.toHaveBeenCalled();
    expect(sent(fetchMock, 'POST')).toHaveLength(0);
  });

  it('shows a stale rejection (409) as an error and reloads, never as success', async () => {
    const fetchMock = serve({
      status: 409,
      body: { message: 'This request changed. Reload and try again.' },
    });
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<StaffEquipmentRequests role="RESOURCE_MANAGER" />);

    fireEvent.change(
      await screen.findByPlaceholderText('Explain why the request is rejected'),
      { target: { value: 'Item reserved elsewhere' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Not rejected');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The list has been reloaded.',
    );
    expect(screen.queryByText(/^Rejected /)).not.toBeInTheDocument();
    expect(sent(fetchMock, 'GET').length).toBeGreaterThanOrEqual(2);
  });

  it('keeps the panel usable after an Approve 409 on a still-Pending request', async () => {
    serve({
      status: 409,
      body: { message: 'This item cannot be reserved now.' },
    });
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<StaffEquipmentRequests role="RESOURCE_MANAGER" />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Approve and reserve' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Not approved');
    expect(
      await screen.findByRole('button', { name: 'Approve and reserve' }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled();
  });

  it('ignores an older reload that answers after a newer one', async () => {
    // GET 1 initial list; GET 2 (after Approve 409) is slow and stale; GET 3 (after Reject) is current.
    let releaseStale: () => void = () => {};
    const gets = [
      () => Promise.resolve([pending]),
      () =>
        new Promise<EquipmentRequest[]>((resolve) => {
          releaseStale = () => resolve([pending]);
        }),
      () => Promise.resolve([] as EquipmentRequest[]),
    ];
    const decisions = [
      { status: 409, body: { message: 'This item cannot be reserved now.' } },
      { status: 201, body: pending },
    ];
    globalThis.fetch = jest.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const reply = init?.method
          ? decisions.shift()!
          : { status: 200, body: await gets.shift()!() };
        expect(String(input)).toMatch(/^\/api\/equipment-requests/);
        return {
          ok: reply.status < 300,
          status: reply.status,
          json: async () => reply.body,
        } as Response;
      },
    ) as typeof fetch;
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<StaffEquipmentRequests role="RESOURCE_MANAGER" />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Approve and reserve' }),
    );
    await screen.findByText('Not approved');
    fireEvent.change(
      screen.getByPlaceholderText('Explain why the request is rejected'),
      { target: { value: 'Item reserved elsewhere' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    await screen.findByText(/^Rejected 28a5…743e/);
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: /EQ-002 · Camera Canon/ }),
      ).not.toBeInTheDocument(),
    );

    await act(async () => releaseStale());
    expect(
      screen.queryByRole('button', { name: /EQ-002 · Camera Canon/ }),
    ).not.toBeInTheDocument();
  });
});
