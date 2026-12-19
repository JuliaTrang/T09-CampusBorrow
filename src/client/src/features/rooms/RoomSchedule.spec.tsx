import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { mockFetch, sent, type Reply } from '../../../test/fetch';
import { todayUtc7, type Room, type Schedule } from './api';
import { RequestRoomForm, RoomSchedule } from './RoomSchedule';

const room: Room = {
  id: '0b6f3c1e-7d2a-4c11-9a5e-3f1b2c4d5e6f',
  code: 'RM-B202',
  name: 'Meeting room B202',
  location: 'Building B',
  capacity: 10,
  operationalStatus: 'IN_SERVICE',
};
const periods: Schedule['periods'] = [
  ['P1', 'MORNING', '07:30', '08:15'],
  ['P2', 'MORNING', '08:15', '09:00'],
  ['P3', 'MORNING', '09:30', '10:15'],
  ['P4', 'MORNING', '10:15', '11:00'],
  ['P5', 'AFTERNOON', '13:30', '14:15'],
].map(([code, session, start, end]) => ({
  code,
  session: session as 'MORNING' | 'AFTERNOON',
  start,
  end,
}));
const date = '2030-01-15';
const schedule: Schedule = {
  room,
  date,
  periods,
  bookings: [
    {
      startAt: '2030-01-15T01:15:00.000Z',
      endAt: '2030-01-15T03:15:00.000Z',
      firstPeriod: 'P2',
      lastPeriod: 'P3',
    },
    {
      startAt: '2030-01-15T06:30:00.000Z',
      endAt: '2030-01-15T07:15:00.000Z',
      firstPeriod: 'P5',
      lastPeriod: 'P5',
    },
  ],
};

function serve(scheduleReply: Reply = { status: 200, body: schedule }) {
  return mockFetch((url) => {
    if (url === '/api/room-bookings/rooms') {
      return { status: 200, body: [room] };
    }
    if (url.startsWith(`/api/room-bookings/rooms/${room.id}/schedule`)) {
      return scheduleReply;
    }
    return undefined;
  });
}

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('S07 room schedule (UC-17)', () => {
  it('opens the first room on today in UTC+7 (TC-83)', async () => {
    const fetchMock = serve();
    render(<RoomSchedule />);

    await screen.findByText('Meeting room B202');
    const [[url]] = sent(fetchMock, 'GET').filter(([u]) =>
      String(u).includes('/schedule'),
    );
    expect(url).toBe(
      `/api/room-bookings/rooms/${room.id}/schedule?date=${todayUtc7()}`,
    );
    expect(screen.getByLabelText('Date')).toHaveValue(todayUtc7());
  });

  it('shows the room details and approved intervals in start order (TC-84, TC-87)', async () => {
    serve();
    render(<RoomSchedule initial={{ roomId: room.id, date }} />);

    expect(await screen.findByText('10 people')).toBeInTheDocument();
    expect(screen.getByText('In service')).toBeInTheDocument();
    const rows = within(
      screen.getByRole('table', { name: 'Approved bookings' }),
    ).getAllByRole('row');
    expect(rows.slice(1).map((row) => row.textContent)).toEqual([
      '08:15 – 10:15 (P2 – P3)Occupied',
      '13:30 – 14:15 (P5)Occupied',
    ]);
  });

  it('states when the room has no approved bookings (TC-84)', async () => {
    serve({ status: 200, body: { ...schedule, bookings: [] } });
    render(<RoomSchedule />);

    expect(
      await screen.findByText(
        'No approved bookings for this room on this date.',
      ),
    ).toBeInTheDocument();
  });

  it('reports a failed load instead of an empty schedule (TC-85)', async () => {
    serve({ status: 500, body: { message: 'Database unavailable' } });
    render(<RoomSchedule />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load the schedule',
    );
    expect(
      screen.queryByText('No approved bookings for this room on this date.'),
    ).not.toBeInTheDocument();
  });

  it('offers a request only for an in-service room (FR-06-06)', async () => {
    serve({
      status: 200,
      body: {
        ...schedule,
        room: { ...room, operationalStatus: 'OUT_OF_SERVICE' },
      },
    });
    const onRequest = jest.fn();
    render(<RoomSchedule onRequest={onRequest} />);

    const button = await screen.findByRole('button', {
      name: 'Request this room',
    });
    expect(button).toBeDisabled();
    expect(screen.getByText(/new requests are disabled/)).toBeInTheDocument();
  });

  it.each<[string, Reply]>([
    ['a free schedule', { status: 200, body: { ...schedule, bookings: [] } }],
    ['an error', { status: 500, body: { message: 'Database unavailable' } }],
  ])(
    'keeps the newest schedule when an older load of the same room answers last with %s',
    async (_, lateReply) => {
      const other: Room = {
        ...room,
        id: '5e4d3c2b-1a09-4f8e-9d7c-6b5a4f3e2d1c',
        code: 'RM-C303',
        name: 'Meeting room C303',
      };
      // Each schedule load waits until the test answers it.
      const answers: ((reply: Reply) => void)[] = [];
      globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
        const reply =
          String(input) === '/api/room-bookings/rooms'
            ? { status: 200, body: [room, other] }
            : await new Promise<Reply>((resolve) => answers.push(resolve));
        return {
          ok: reply.status < 300,
          status: reply.status,
          json: async () => reply.body,
        } as Response;
      }) as typeof fetch;
      render(<RoomSchedule initial={{ roomId: room.id, date }} />);

      // A → B → A: two loads of A are in flight with the same room and date.
      const select = await screen.findByLabelText('Room');
      fireEvent.change(select, { target: { value: other.id } });
      fireEvent.change(select, { target: { value: room.id } });
      await waitFor(() => expect(answers).toHaveLength(3));
      const [olderA, b, newerA] = answers;

      await act(async () => newerA({ status: 200, body: schedule }));
      expect(
        screen.getByRole('table', { name: 'Approved bookings' }),
      ).toBeInTheDocument();

      await act(async () => {
        olderA(lateReply);
        b({ status: 200, body: { ...schedule, room: other, bookings: [] } });
      });
      expect(
        screen.getByRole('table', { name: 'Approved bookings' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Meeting room B202')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(
        screen.queryByText('No approved bookings for this room on this date.'),
      ).not.toBeInTheDocument();
    },
  );

  it('hides the request action from staff', async () => {
    serve();
    render(<RoomSchedule />);
    await screen.findByText('Meeting room B202');
    expect(
      screen.queryByRole('button', { name: 'Request this room' }),
    ).not.toBeInTheDocument();
  });
});

function renderForm(reply: Reply = { status: 201, body: {} }) {
  const fetchMock = mockFetch((url, init) =>
    url === '/api/room-bookings' && init?.method === 'POST' ? reply : undefined,
  );
  const onSubmitted = jest.fn();
  render(
    <RequestRoomForm
      schedule={schedule}
      onBack={jest.fn()}
      onSubmitted={onSubmitted}
    />,
  );
  return { fetchMock, onSubmitted };
}

function fill(values: {
  first?: string;
  last?: string;
  headcount?: string;
  purpose?: string;
}) {
  if (values.first) {
    fireEvent.change(screen.getByLabelText('First period *'), {
      target: { value: values.first },
    });
  }
  if (values.last) {
    fireEvent.change(screen.getByLabelText('Last period *'), {
      target: { value: values.last },
    });
  }
  if (values.headcount !== undefined) {
    fireEvent.change(screen.getByLabelText(/Headcount/), {
      target: { value: values.headcount },
    });
  }
  if (values.purpose !== undefined) {
    fireEvent.change(screen.getByLabelText(/Purpose/), {
      target: { value: values.purpose },
    });
  }
}

const submit = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Submit request' }));

describe('S08 room booking form (UC-18)', () => {
  it('offers only later periods of the same session as the last period (TC-90)', () => {
    renderForm();
    fill({ first: 'P3' });

    const options = within(screen.getByLabelText('Last period *'))
      .getAllByRole('option')
      .map((option) => option.getAttribute('value'));
    expect(options).toEqual(['', 'P3', 'P4']);
    expect(screen.getByLabelText('Last period *')).toHaveValue('P3');
  });

  it('shows the derived interval including the break (TC-89)', () => {
    renderForm();
    fill({ first: 'P2', last: 'P3' });
    expect(
      screen.getByText(/Reserved interval: 08:15 – 10:15 \(UTC\+7\)/),
    ).toBeInTheDocument();
  });

  it.each(['0', '2.5', '11', ''])(
    'names the headcount rule for %p and keeps the values (TC-93)',
    (headcount) => {
      const { fetchMock } = renderForm();
      fill({ first: 'P2', last: 'P3', headcount, purpose: 'Club meeting' });
      submit();

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Enter a whole number from 1 to 10.',
      );
      expect(screen.getByLabelText(/Purpose/)).toHaveValue('Club meeting');
      expect(sent(fetchMock, 'POST')).toHaveLength(0);
    },
  );

  it('requires a period selection and a purpose', () => {
    const { fetchMock } = renderForm();
    submit();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Choose consecutive periods in one morning or afternoon session.',
    );
    fill({ first: 'P1', last: 'P1', headcount: '5', purpose: '   ' });
    submit();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a purpose of 1–500 characters.',
    );
    expect(sent(fetchMock, 'POST')).toHaveLength(0);
  });

  it('posts the booking only after confirmation (TC-89)', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false);
    const { fetchMock, onSubmitted } = renderForm();
    fill({ first: 'P2', last: 'P3', headcount: '10', purpose: ' Club ' });

    submit();
    expect(sent(fetchMock, 'POST')).toHaveLength(0);

    confirm.mockReturnValueOnce(true);
    submit();
    await waitFor(() => expect(onSubmitted).toHaveBeenCalled());
    const [[, init]] = sent(fetchMock, 'POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      resourceId: room.id,
      bookingDate: date,
      firstPeriod: 'P2',
      lastPeriod: 'P3',
      headcount: 10,
      purpose: 'Club',
    });
  });

  it('shows an overlap conflict and keeps the entered values (TC-95)', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    const { onSubmitted } = renderForm({
      status: 409,
      body: { message: 'The selected periods overlap an approved booking.' },
    });
    fill({ first: 'P2', last: 'P2', headcount: '4', purpose: 'Club' });
    submit();

    expect(
      await screen.findByText('Request not submitted'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('The selected periods overlap an approved booking.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Headcount/)).toHaveValue(4);
    expect(onSubmitted).not.toHaveBeenCalled();
  });
});
