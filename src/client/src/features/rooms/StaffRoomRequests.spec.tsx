import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { mockFetch, sent, type Reply } from '../../../test/fetch';
import type { RoomBooking } from './api';
import { StaffRoomRequests } from './StaffRoomRequests';

const pending: RoomBooking = {
  id: '3c2b1a09-8f7e-4d6c-9b5a-4e3d2c1b0a9f',
  status: 'PENDING',
  version: 1,
  bookingDate: '2030-01-15',
  firstPeriod: 'P1',
  lastPeriod: 'P2',
  startAt: '2030-01-15T00:30:00.000Z',
  endAt: '2030-01-15T02:00:00.000Z',
  headcount: 25,
  purpose: 'Club meeting',
  decisionReason: null,
  cancellationReason: null,
  borrower: 'borrower1',
  room: { code: 'RM-A101', name: 'Lecture room A101' },
  roomCapacity: 40,
  roomVisibility: 'VISIBLE',
  roomStatus: 'IN_SERVICE',
  overlapsApproved: true,
};

function serve(decisionReply: Reply = { status: 201, body: pending }) {
  return mockFetch((url, init) => {
    if (url === '/api/room-bookings' && !init?.method) {
      return { status: 200, body: [pending] };
    }
    if (url.endsWith('/decision')) return decisionReply;
    return undefined;
  });
}

const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('S09 room requests (UC-19)', () => {
  it('shows the request, room capacity and approved overlap', async () => {
    serve();
    render(<StaffRoomRequests />);

    expect(await screen.findByText('25 / 40')).toBeInTheDocument();
    expect(
      screen.getByText('Overlaps an approved booking'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('07:30 – 09:00 (P1 – P2)')).not.toHaveLength(0);
  });

  it('requires a rejection reason of 1–500 characters (TC-103)', async () => {
    const fetchMock = serve();
    render(<StaffRoomRequests />);
    await screen.findByText('25 / 40');

    fireEvent.change(screen.getByLabelText(/Rejection reason/), {
      target: { value: '    ' },
    });
    click('Reject');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a rejection reason of 1–500 characters.',
    );
    expect(sent(fetchMock, 'POST')).toHaveLength(0);
  });

  it('rejects with the trimmed reason after confirmation (TC-104)', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    const fetchMock = serve();
    render(<StaffRoomRequests />);
    await screen.findByText('25 / 40');

    fireEvent.change(screen.getByLabelText(/Rejection reason/), {
      target: { value: '  Exam week  ' },
    });
    click('Reject');

    expect(await screen.findByText(/Rejected/)).toBeInTheDocument();
    const [[, init]] = sent(fetchMock, 'POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      decision: 'REJECT',
      expectedVersion: 1,
      reason: 'Exam week',
    });
  });

  it('approves with the loaded version only after confirmation (TC-102)', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    const fetchMock = serve();
    render(<StaffRoomRequests />);
    await screen.findByText('25 / 40');

    click('Approve and reserve');
    expect(sent(fetchMock, 'POST')).toHaveLength(0);

    confirm.mockReturnValue(true);
    click('Approve and reserve');
    expect(await screen.findByText(/Approved/)).toBeInTheDocument();
    const [[url, init]] = sent(fetchMock, 'POST');
    expect(url).toBe(`/api/room-bookings/${pending.id}/decision`);
    expect(JSON.parse(String(init?.body))).toEqual({
      decision: 'APPROVE',
      expectedVersion: 1,
    });
  });

  it('shows an overlap conflict and reloads the queue (TC-106, TC-107)', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    const fetchMock = serve({
      status: 409,
      body: {
        message:
          'This room interval is no longer available. Refresh and review the request.',
      },
    });
    render(<StaffRoomRequests />);
    await screen.findByText('25 / 40');

    click('Approve and reserve');

    expect(await screen.findByText('Not approved')).toBeInTheDocument();
    expect(
      screen.getByText(/This room interval is no longer available/),
    ).toBeInTheDocument();
    expect(
      sent(fetchMock, 'GET').filter(([url]) => url === '/api/room-bookings'),
    ).toHaveLength(2);
  });

  it('shows an empty queue and a failed load differently', async () => {
    mockFetch(() => ({ status: 200, body: [] }));
    render(<StaffRoomRequests />);
    expect(
      await screen.findByText('No room requests to review.'),
    ).toBeInTheDocument();
    cleanup();

    mockFetch(() => ({ status: 500, body: { message: 'Server error' } }));
    render(<StaffRoomRequests />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load room requests',
    );
  });
});
