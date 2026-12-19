import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { mockFetch, sent, type Reply } from '../../../test/fetch';
import type { RoomBooking } from './api';
import { MyRoomBookings } from './MyRoomBookings';

const approved: RoomBooking = {
  id: '5d0c4a8e-2b1f-4e3a-9c7d-6a5b4c3d2e1f',
  status: 'APPROVED',
  version: 2,
  bookingDate: '2030-01-15',
  firstPeriod: 'P2',
  lastPeriod: 'P3',
  startAt: '2030-01-15T01:15:00.000Z',
  endAt: '2030-01-15T03:15:00.000Z',
  headcount: 8,
  purpose: 'Club meeting',
  decisionReason: null,
  cancellationReason: null,
  borrower: 'borrower1',
  room: { code: 'RM-B202', name: 'Meeting room B202' },
};
const started: RoomBooking = {
  ...approved,
  id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  bookingDate: '2020-01-15',
  startAt: '2020-01-15T01:15:00.000Z',
  endAt: '2020-01-15T03:15:00.000Z',
};
const rejected: RoomBooking = {
  ...approved,
  id: '1f2e3d4c-5b6a-4978-8a6b-5c4d3e2f1a0b',
  status: 'REJECTED',
  decisionReason: 'Exam week',
};

function serve(cancelReply: Reply = { status: 201, body: approved }) {
  return mockFetch((url, init) => {
    if (url === '/api/room-bookings' && !init?.method) {
      return { status: 200, body: [approved, started, rejected] };
    }
    if (url.endsWith('/cancel')) return cancelReply;
    return undefined;
  });
}

async function openPanel() {
  render(<MyRoomBookings />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Cancel booking' }),
  );
  return screen.getByRole('form', { name: 'Confirm booking cancellation' });
}

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('S10 room bookings (UC-20)', () => {
  it('offers cancellation only before the start and shows the rejection reason (TC-110, TC-111)', async () => {
    serve();
    render(<MyRoomBookings />);

    expect(
      await screen.findAllByRole('button', { name: 'Cancel booking' }),
    ).toHaveLength(1);
    expect(screen.getByText('Exam week')).toBeInTheDocument();
  });

  it('cancels without a reason after confirmation (TC-108, TC-113)', async () => {
    const fetchMock = serve();
    await openPanel();
    expect(sent(fetchMock, 'POST')).toHaveLength(0);

    fireEvent.change(screen.getByLabelText(/Cancellation reason/), {
      target: { value: '   ' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm cancellation' }),
    );

    expect(await screen.findByText('Booking cancelled')).toBeInTheDocument();
    expect(
      screen.getByText(/the room interval is released/),
    ).toBeInTheDocument();
    const [[url, init]] = sent(fetchMock, 'POST');
    expect(url).toBe(`/api/room-bookings/${approved.id}/cancel`);
    expect(JSON.parse(String(init?.body))).toEqual({});
  });

  it('sends a trimmed optional reason', async () => {
    const fetchMock = serve();
    await openPanel();
    fireEvent.change(screen.getByLabelText(/Cancellation reason/), {
      target: { value: '  Plans changed  ' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm cancellation' }),
    );

    await screen.findByText('Booking cancelled');
    const [[, init]] = sent(fetchMock, 'POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      reason: 'Plans changed',
    });
  });

  it('reloads and explains a 409 (TC-111)', async () => {
    const fetchMock = serve({
      status: 409,
      body: {
        message: 'This booking has started and can no longer be cancelled.',
      },
    });
    await openPanel();
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm cancellation' }),
    );

    expect(
      await screen.findByText('Booking not cancelled'),
    ).toBeInTheDocument();
    expect(
      sent(fetchMock, 'GET').filter(([url]) => url === '/api/room-bookings'),
    ).toHaveLength(2);
  });

  it('shows a failed load as an error', async () => {
    mockFetch(() => ({ status: 500, body: { message: 'Server error' } }));
    render(<MyRoomBookings />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load room bookings',
    );
  });
});
