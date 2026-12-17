import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { mockFetch, sent, type Reply } from '../../../test/fetch';
import type { EquipmentRequest } from './api';
import { HandoverAndReturns } from './HandoverAndReturns';

const reserved: EquipmentRequest = {
  id: '5d0b6c1e-2f3a-4b5c-8d9e-0a1b2c3d4e5f',
  status: 'APPROVED',
  version: 2,
  purpose: 'Seminar presentation',
  proposedPickupAt: '2020-01-10T02:00:00.000Z',
  confirmedPickupAt: '2020-01-10T02:00:00.000Z',
  returnDueAt: '2099-01-12T02:00:00.000Z',
  collectBefore: '2099-01-11T02:00:00.000Z',
  handedOverAt: null,
  returnedAt: null,
  overdue: false,
  decisionReason: null,
  borrower: 'borrower1',
  borrowerActive: true,
  item: { code: 'EQ-001', name: 'Projector Epson' },
  itemStatus: 'IN_SERVICE',
  itemOccupancy: 'APPROVED',
};
const overdueLoan: EquipmentRequest = {
  ...reserved,
  id: '9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a',
  status: 'ON_LOAN',
  version: 3,
  returnDueAt: '2020-01-12T02:00:00.000Z',
  handedOverAt: '2020-01-10T02:30:00.000Z',
  overdue: true,
  borrower: 'borrower2',
  item: { code: 'EQ-002', name: 'Camera Canon' },
  itemOccupancy: 'ON_LOAN',
};

function serve(
  requests: EquipmentRequest[] = [reserved, overdueLoan],
  action: Reply = { status: 201, body: { ...reserved, status: 'ON_LOAN' } },
) {
  return mockFetch((url, init) => {
    if (url === '/api/equipment-requests' && !init?.method) {
      return { status: 200, body: requests };
    }
    if (url === '/api/equipment-requests/overdue') {
      return {
        status: 200,
        body: requests.filter((request) => request.overdue),
      };
    }
    if (url.endsWith('/handover') || url.endsWith('/return')) return action;
    return undefined;
  });
}

const reloads = (fetchMock: ReturnType<typeof mockFetch>) =>
  sent(fetchMock, 'GET').filter(([url]) => url === '/api/equipment-requests')
    .length;

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('S06 Handover and returns (UC-13, UC-14, UC-16)', () => {
  it('records a handover only after confirmation and reloads', async () => {
    const fetchMock = serve();
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false);
    render(<HandoverAndReturns />);

    const action = await screen.findByRole('button', {
      name: 'Record handover',
    });
    fireEvent.click(action);
    expect(confirm).toHaveBeenCalled();
    expect(sent(fetchMock, 'POST')).toHaveLength(0);

    confirm.mockReturnValueOnce(true);
    fireEvent.click(action);

    expect(await screen.findByRole('status')).toHaveTextContent(
      'On loan · EQ-001 Projector Epson',
    );
    const [[url]] = sent(fetchMock, 'POST');
    expect(url).toBe(`/api/equipment-requests/${reserved.id}/handover`);
    expect(reloads(fetchMock)).toBe(2);
  });

  it.each([
    [
      'before the confirmed pickup (TC-74)',
      {
        confirmedPickupAt: '2099-01-10T02:00:00.000Z',
      },
      'Pickup time has not arrived.',
    ],
    [
      'for an inactive Borrower (TC-75)',
      { borrowerActive: false },
      'Borrower inactive.',
    ],
    [
      'for an out-of-service item (TC-76)',
      { itemStatus: 'OUT_OF_SERVICE' },
      'Item out of service.',
    ],
    [
      'after Collect before',
      { status: 'EXPIRED' },
      'Collection window expired.',
    ],
  ])('disables handover %s and says why', async (_, change, reason) => {
    serve([{ ...reserved, ...change }]);
    render(<HandoverAndReturns />);

    expect(
      await screen.findByRole('button', { name: 'Record handover' }),
    ).toBeDisabled();
    expect(screen.getByRole('note')).toHaveTextContent(reason);
  });

  it('shows a refused handover (409) as an error and reloads, never as success', async () => {
    const fetchMock = serve(undefined, {
      status: 409,
      body: { message: 'The collection window has expired.' },
    });
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<HandoverAndReturns />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Record handover' }),
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not handed over');
    expect(alert).toHaveTextContent('The collection window has expired.');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(reloads(fetchMock)).toBe(2);
  });

  it('keeps the handover usable after a 409 that leaves the request unchanged', async () => {
    // The server clock says pickup is not reached; the reload returns the same version.
    const actions: Reply[] = [
      { status: 409, body: { message: 'Pickup time has not arrived.' } },
      { status: 201, body: { ...reserved, status: 'ON_LOAN' } },
    ];
    const fetchMock = mockFetch((url) => {
      if (url.endsWith('/handover')) return actions.shift();
      return {
        status: 200,
        body: url === '/api/equipment-requests' ? [reserved] : [],
      };
    });
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<HandoverAndReturns />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Record handover' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pickup time has not arrived.',
    );
    await waitFor(() => expect(reloads(fetchMock)).toBe(2));

    const retry = screen.getByRole('button', { name: 'Record handover' });
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);

    expect(await screen.findByRole('status')).toHaveTextContent(
      'On loan · EQ-001 Projector Epson',
    );
    expect(sent(fetchMock, 'POST')).toHaveLength(2);
  });

  it('lists overdue loans and records a confirmed return (TC-78, TC-82)', async () => {
    const fetchMock = serve(undefined, {
      status: 201,
      body: {
        ...overdueLoan,
        status: 'RETURNED',
        returnedAt: '2020-01-13T02:00:00.000Z',
      },
    });
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<HandoverAndReturns />);

    fireEvent.click(await screen.findByRole('tab', { name: /Overdue/ }));
    const list = screen.getByRole('list', { name: 'Overdue' });
    expect(within(list).getByText('Overdue')).toBeInTheDocument();
    expect(list).toHaveTextContent('EQ-002 · Camera Canon');
    expect(list).not.toHaveTextContent('EQ-001');

    fireEvent.click(screen.getByRole('button', { name: 'Record return' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Returned · EQ-002 Camera Canon',
    );
    const [[url, init]] = sent(fetchMock, 'POST');
    expect(url).toBe(`/api/equipment-requests/${overdueLoan.id}/return`);
    expect(JSON.parse(String(init?.body))).toEqual({ receiptConfirmed: true });
  });

  it('shows each empty view with its own message', async () => {
    serve([]);
    render(<HandoverAndReturns />);

    expect(
      await screen.findByText(
        'No approved reservations are waiting for collection.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /On loan/ }));
    expect(screen.getByText('No items are on loan.')).toBeInTheDocument();
  });

  it('reports a failed read instead of showing an empty list (UC-16 E3)', async () => {
    mockFetch((url) =>
      url === '/api/equipment-requests/overdue'
        ? { status: 500, body: { message: 'Database unavailable' } }
        : { status: 200, body: [] },
    );
    render(<HandoverAndReturns />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Database unavailable',
    );
    expect(screen.queryByText(/No approved reservations/)).toBeNull();
  });
});
