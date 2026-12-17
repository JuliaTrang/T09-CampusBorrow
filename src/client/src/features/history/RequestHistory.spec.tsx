import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { mockFetch, sent } from '../../../test/fetch';
import App from '../../App';
import type { HistoryEvent, HistoryPage, RequestDetail } from './api';
import { RequestDetails } from './RequestDetails';
import { RequestHistory } from './RequestHistory';

const requestId = '017a6c24-effc-40e7-adef-c2576d1a1f4d';
const approved: HistoryEvent = {
  id: 'e2',
  eventType: 'EQ_REQUEST_APPROVED',
  occurredAt: '2030-01-09T03:00:00.000Z',
  targetType: 'EQUIPMENT_REQUEST',
  targetId: requestId,
  targetName: null,
  resource: { code: 'EQ-001', name: 'Projector Epson' },
  fromState: 'PENDING',
  toState: 'APPROVED',
  reason: null,
  details: { confirmedPickupAt: '2030-01-10T02:00:00.000Z' },
  actor: { role: 'RESOURCE_MANAGER', name: 'Second Manager', self: false },
};
const autoRejected: HistoryEvent = {
  ...approved,
  id: 'e3',
  eventType: 'EQ_REQUEST_AUTO_REJECTED',
  targetId: '9b1c2d3e-4a5b-4c6d-8e7f-0123456789ab',
  toState: 'REJECTED',
  reason: 'Equipment has been reserved for another request',
  details: null,
  actor: null,
};
const submitted: HistoryEvent = {
  ...approved,
  id: 'e1',
  eventType: 'EQ_REQUEST_SUBMITTED',
  occurredAt: '2030-01-08T03:00:00.000Z',
  fromState: null,
  toState: 'PENDING',
  details: null,
  actor: { role: 'BORROWER', name: 'Borrower One', self: true },
};

function page(items: HistoryEvent[], number = 1, total = items.length) {
  return { items, page: number, pageSize: 20, total } as HistoryPage;
}

const detail: RequestDetail = {
  request: {
    kind: 'EQUIPMENT',
    id: requestId,
    status: 'APPROVED',
    overdue: false,
    purpose: 'Classroom presentation',
    borrower: 'Borrower One',
    resource: { code: 'EQ-001', name: 'Projector Epson' },
    createdAt: '2030-01-08T03:00:00.000Z',
    decidedAt: '2030-01-09T03:00:00.000Z',
    decisionReason: null,
    cancellationReason: null,
    proposedPickupAt: '2030-01-10T02:00:00.000Z',
    confirmedPickupAt: '2030-01-10T02:00:00.000Z',
    collectBefore: '2030-01-11T02:00:00.000Z',
    returnDueAt: '2030-01-11T11:00:00.000Z',
    handedOverAt: null,
    returnedAt: null,
    cancellationCause: null,
  },
  events: [approved, submitted],
};

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('S12 Request history (UC-21)', () => {
  it('lists events newest first with request, actor, status and reason', async () => {
    const fetchMock = mockFetch((url) =>
      url === '/api/history?page=1'
        ? { status: 200, body: page([autoRejected, approved]) }
        : undefined,
    );
    render(<RequestHistory isAdmin={false} />);

    const rows = await screen.findAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent('Rejected by the system');
    expect(rows[1]).toHaveTextContent('System');
    expect(rows[1]).toHaveTextContent('reserved for another request');
    expect(rows[2]).toHaveTextContent('Approved · pickup 10 Jan 2030, 09:00');
    expect(rows[2]).toHaveTextContent('Second Manager (RM)');
    expect(rows[2]).toHaveTextContent('EQ-001 Projector Epson');
    expect(screen.getByRole('status')).toHaveTextContent(
      '2 events · page 1 of 1',
    );
    expect(screen.getByText(/Admin-only account events/)).toBeInTheDocument();
    // Reading history is a GET only (FR-08-02).
    expect(sent(fetchMock, 'GET')).toHaveLength(1);
    expect(fetchMock.mock.calls.every(([, init]) => !init?.method)).toBe(true);
  });

  it('pages through the events', async () => {
    const fetchMock = mockFetch((url) => {
      if (url === '/api/history?page=1') {
        return { status: 200, body: page([approved], 1, 21) };
      }
      if (url === '/api/history?page=2') {
        return { status: 200, body: page([submitted], 2, 21) };
      }
      return undefined;
    });
    render(<RequestHistory isAdmin />);
    await screen.findByText(/page 1 of 2/);
    expect(
      screen.getByRole('button', { name: 'Previous page' }),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));

    await screen.findByText(/page 2 of 2/);
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('names the account of an Admin-only event', async () => {
    mockFetch(() => ({
      status: 200,
      body: page([
        {
          ...approved,
          eventType: 'ACCOUNT_DEACTIVATED',
          targetType: 'ACCOUNT',
          targetName: 'Old Borrower',
          resource: null,
          toState: 'INACTIVE',
        },
      ]),
    }));
    render(<RequestHistory isAdmin />);

    const row = (await screen.findAllByRole('row'))[1];
    expect(row).toHaveTextContent('Account Old Borrower');
    expect(row).toHaveTextContent('Account deactivated');
    expect(within(row).getByText('Inactive')).toBeInTheDocument();
  });

  it('reports a failed read instead of an empty list, then retries (UC-21 E5)', async () => {
    let fail = true;
    mockFetch(() =>
      fail
        ? { status: 500, body: { message: 'Database unavailable' } }
        : { status: 200, body: page([]) },
    );
    render(<RequestHistory isAdmin={false} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Database unavailable',
    );
    expect(screen.queryByText(/No events/)).not.toBeInTheDocument();

    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(
      await screen.findByText('No events are recorded yet.'),
    ).toBeInTheDocument();
  });

  it('opens a request’s detail and returns to the same list', async () => {
    mockFetch((url) => {
      if (url === '/api/history?page=1') {
        return { status: 200, body: page([approved]) };
      }
      if (url === `/api/history/requests/${requestId}`) {
        return { status: 200, body: detail };
      }
      return undefined;
    });
    render(<RequestHistory isAdmin={false} />);

    fireEvent.click(
      await screen.findByRole('button', { name: /Open request 017a/ }),
    );

    expect(
      await screen.findByText(/Borrower: Borrower One/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to history' }));
    expect(
      await screen.findByRole('heading', { name: 'Events (newest first)' }),
    ).toBeInTheDocument();
  });
});

describe('S10a Request details and history (UC-21)', () => {
  it('shows the Borrower’s request, its times and viewer-safe events', async () => {
    mockFetch(() => ({
      status: 200,
      body: {
        ...detail,
        events: [
          {
            ...approved,
            actor: { role: 'RESOURCE_MANAGER', name: null, self: false },
          },
          submitted,
        ],
      },
    }));
    render(
      <RequestDetails id={requestId} viewer="BORROWER" onBack={() => {}} />,
    );

    const heading = await screen.findByRole('heading', {
      name: /017a…1f4d · EQ-001 Projector Epson/,
    });
    expect(heading).toHaveFocus();
    expect(screen.getByText('Collect before').nextSibling).toHaveTextContent(
      '11 Jan 2030, 09:00',
    );
    const rows = screen.getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Resource Manager');
    expect(rows[1]).not.toHaveTextContent('Second Manager');
    expect(rows[2]).toHaveTextContent('You');
    expect(screen.queryByText(/Borrower: /)).not.toBeInTheDocument();
    expect(screen.getByText('Viewer-safe history')).toBeInTheDocument();
  });

  it('shows a room booking and an overdue-free derived status', async () => {
    mockFetch(() => ({
      status: 200,
      body: {
        request: {
          kind: 'ROOM',
          id: requestId,
          status: 'CANCELLED',
          purpose: 'Club meeting',
          borrower: 'Borrower One',
          resource: { code: 'R-01', name: 'Seminar room' },
          createdAt: '2030-01-08T03:00:00.000Z',
          decidedAt: null,
          decisionReason: null,
          cancellationReason: 'Meeting moved',
          bookingDate: '2030-01-16',
          firstPeriod: 'P1',
          lastPeriod: 'P2',
          startAt: '2030-01-16T00:30:00.000Z',
          endAt: '2030-01-16T02:00:00.000Z',
          headcount: 12,
        },
        events: [],
      },
    }));
    render(
      <RequestDetails id={requestId} viewer="BORROWER" onBack={() => {}} />,
    );

    expect(
      await screen.findByText('2030-01-16 · periods P1–P2'),
    ).toBeInTheDocument();
    expect(screen.getByText('Meeting moved')).toBeInTheDocument();
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(
      screen.getByText('No events are recorded for this request.'),
    ).toBeInTheDocument();
  });

  it('shows a generic denial for another Borrower’s request (TC-09)', async () => {
    const onBack = jest.fn();
    mockFetch(() => ({ status: 403, body: { message: 'Forbidden resource' } }));
    render(<RequestDetails id={requestId} viewer="BORROWER" onBack={onBack} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You are not allowed to view this history.',
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Back to my requests' }),
    );
    expect(onBack).toHaveBeenCalled();
  });

  it('flags an overdue loan', async () => {
    mockFetch(() => ({
      status: 200,
      body: {
        ...detail,
        request: {
          ...detail.request,
          status: 'ON_LOAN',
          overdue: true,
          handedOverAt: '2030-01-10T02:30:00.000Z',
        },
      },
    }));
    render(<RequestDetails id={requestId} viewer="STAFF" onBack={() => {}} />);

    expect(await screen.findByText('Overdue')).toBeInTheDocument();
    expect(screen.getByText('On loan')).toBeInTheDocument();
    expect(screen.getByText('Handed over')).toBeInTheDocument();
  });
});

describe('S10 My requests → S10a', () => {
  it('opens the Borrower’s request history and goes back to the list', async () => {
    mockFetch((url) => {
      if (url === '/api/auth/me') {
        return {
          status: 200,
          body: {
            id: 'u1',
            username: 'borrower1',
            displayName: 'Borrower One',
            role: 'BORROWER',
          },
        };
      }
      if (url === '/api/equipment-requests') {
        return {
          status: 200,
          body: [
            {
              ...detail.request,
              version: 2,
              item: detail.request.resource,
            },
          ],
        };
      }
      if (url === `/api/history/requests/${requestId}`) {
        return { status: 200, body: detail };
      }
      return undefined;
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'My requests' }));

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'View history of Projector Epson 017a…1f4d',
      }),
    );

    expect(
      await screen.findByRole('heading', {
        name: 'Request details and history',
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Classroom presentation', { exact: false }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Back to my requests' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'My requests' }),
    ).toBeInTheDocument();
  });

  it('opens a room booking’s history and goes back to the Rooms tab (FR-08-05)', async () => {
    const bookingId = '5d0c4a8e-2b1f-4e3a-9c7d-6a5b4c3d2e1f';
    const booking = {
      kind: 'ROOM',
      id: bookingId,
      status: 'APPROVED',
      purpose: 'Club meeting',
      borrower: 'Borrower One',
      resource: { code: 'RM-B202', name: 'Meeting room B202' },
      createdAt: '2030-01-08T03:00:00.000Z',
      decidedAt: '2030-01-09T03:00:00.000Z',
      decisionReason: null,
      cancellationReason: null,
      bookingDate: '2030-01-15',
      firstPeriod: 'P2',
      lastPeriod: 'P3',
      startAt: '2030-01-15T01:15:00.000Z',
      endAt: '2030-01-15T03:15:00.000Z',
      headcount: 8,
    };
    mockFetch((url) => {
      if (url === '/api/auth/me') {
        return {
          status: 200,
          body: {
            id: 'u1',
            username: 'borrower1',
            displayName: 'Borrower One',
            role: 'BORROWER',
          },
        };
      }
      if (url === '/api/equipment-requests') return { status: 200, body: [] };
      if (url === '/api/room-bookings') {
        return {
          status: 200,
          body: [
            {
              ...booking,
              version: 2,
              borrower: 'borrower1',
              room: booking.resource,
            },
          ],
        };
      }
      if (url === `/api/history/requests/${bookingId}`) {
        return { status: 200, body: { request: booking, events: [] } };
      }
      return undefined;
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'My requests' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Rooms' }));

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'View history of Meeting room B202 5d0c…2e1f',
      }),
    );

    expect(
      await screen.findByRole('heading', {
        name: 'Request details and history',
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('2030-01-15 · periods P2–P3'),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Back to my requests' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Room bookings' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rooms' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
