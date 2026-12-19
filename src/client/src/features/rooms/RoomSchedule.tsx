import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../equipment/api';
import {
  getSchedule,
  listRooms,
  periodStart,
  showDate,
  showInterval,
  submitBooking,
  todayUtc7,
  type Room,
  type Schedule,
} from './api';

export const PERIOD_RULE =
  'Choose consecutive periods in one morning or afternoon session.';

function StatusBadge({ room }: { room: Room }) {
  const outOfService = room.operationalStatus === 'OUT_OF_SERVICE';
  return (
    <span className={`badge ${outOfService ? 'oos' : 'neutral'}`}>
      {outOfService ? 'Out of service' : 'In service'}
    </span>
  );
}

function RoomSummary({ room }: { room: Room }) {
  return (
    <>
      <div className="detail-title">
        <h3>
          {room.name} <span className="muted">{room.code}</span>
        </h3>
        <p className="muted">{room.location}</p>
      </div>
      <dl className="item-state">
        <div>
          <dt>Capacity</dt>
          <dd>{room.capacity} people</dd>
        </div>
        <div>
          <dt>Operational status</dt>
          <dd>
            <StatusBadge room={room} />
          </dd>
        </div>
      </dl>
    </>
  );
}

// S07 Room schedule (UC-17): the Approved intervals of one room on one date.
// Pending requests never appear, and other bookings show no requester (BR-19).
export function RoomSchedule({
  initial,
  onRequest,
}: {
  initial?: { roomId: string; date: string };
  onRequest?: (schedule: Schedule) => void;
}) {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [roomsError, setRoomsError] = useState('');
  const [roomId, setRoomId] = useState(initial?.roomId ?? '');
  const [date, setDate] = useState(initial?.date ?? todayUtc7());
  const [loaded, setLoaded] = useState<{
    key: string;
    schedule?: Schedule;
    error?: string;
  } | null>(null);

  useEffect(() => {
    listRooms()
      .then((list) => {
        setRooms(list);
        setRoomId((current) => current || list[0]?.id || '');
      })
      .catch((failure: Error) => setRoomsError(failure.message));
  }, []);

  // Only the newest load may update the view. A key check is not enough: going
  // A → B → A leaves two loads of A in flight, and the older one may answer last.
  const key = `${roomId}|${date}`;
  useEffect(() => {
    if (!roomId || !date) return;
    let active = true;
    getSchedule(roomId, date)
      .then((schedule) => {
        if (active) setLoaded({ key, schedule });
      })
      .catch((failure: Error) => {
        if (active) setLoaded({ key, error: failure.message });
      });
    return () => {
      active = false;
    };
  }, [roomId, date, key]);

  if (roomsError) {
    return (
      <div className="alert" role="alert">
        <strong>Could not load rooms</strong>
        <p>{roomsError}</p>
      </div>
    );
  }
  if (!rooms) return <p className="loading">Loading…</p>;
  if (rooms.length === 0) {
    return (
      <section className="card">
        <p className="empty">No rooms to display.</p>
      </section>
    );
  }

  const current = loaded?.key === key ? loaded : null;
  const schedule = current?.schedule;

  return (
    <section className="card catalogue" aria-label="Room schedule">
      <header className="panel-head">
        <h2>Schedule</h2>
        <span className="muted">{date ? showDate(date) : '–'}</span>
      </header>
      <div className="catalog-filters">
        <div className="field">
          <label htmlFor="schedule-room">Room</label>
          <select
            id="schedule-room"
            value={roomId}
            onChange={(event) => setRoomId(event.target.value)}
          >
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.code} · {room.name}
                {room.visibility === 'HIDDEN' ? ' (Hidden)' : ''}
              </option>
            ))}
          </select>
        </div>
        <label className="field">
          Date
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </label>
      </div>

      {!date ? (
        <p className="empty">Choose a date to see the schedule.</p>
      ) : current?.error ? (
        // A failed read is an error, never an empty (free) schedule (UC-17 E2).
        <div className="alert" role="alert">
          <strong>Could not load the schedule</strong>
          <p>
            {current.error} The room is not shown as free until the schedule
            loads.
          </p>
        </div>
      ) : !schedule ? (
        <p className="loading">Loading…</p>
      ) : (
        <div className="panel-body scroll-panel">
          <RoomSummary room={schedule.room} />
          <h3>Approved bookings</h3>
          {schedule.bookings.length === 0 ? (
            <p className="empty">
              No approved bookings for this room on this date.
            </p>
          ) : (
            <table className="catalog-table" aria-label="Approved bookings">
              <thead>
                <tr>
                  <th scope="col">Reserved interval (UTC+7)</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {schedule.bookings.map((booking) => (
                  <tr key={booking.startAt}>
                    <td>{showInterval(booking)}</td>
                    <td>
                      <span className="badge warn">Occupied</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {schedule.room.operationalStatus === 'OUT_OF_SERVICE' && (
            <p className="hint">
              This room is out of service. You can view its schedule, but new
              requests are disabled.
            </p>
          )}
          {onRequest && (
            <div className="actions">
              <button
                type="button"
                className="btn"
                disabled={schedule.room.operationalStatus !== 'IN_SERVICE'}
                onClick={() => onRequest(schedule)}
              >
                Request this room
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

type FieldError = {
  field: 'date' | 'periods' | 'headcount' | 'purpose';
  message: string;
};

// S08 Room booking (screen specification 6.2.5). The server derives the interval and
// rechecks everything; the client checks first so the Borrower can fix fields in place.
export function RequestRoomForm({
  schedule,
  onBack,
  onSubmitted,
}: {
  schedule: Schedule;
  onBack: () => void;
  onSubmitted: () => void;
}) {
  const { room, periods } = schedule;
  const [date, setDate] = useState(schedule.date);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [headcount, setHeadcount] = useState('');
  const [purpose, setPurpose] = useState('');
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const [formError, setFormError] = useState('');
  const [blockedError, setBlockedError] = useState('');
  const [busy, setBusy] = useState(false);

  const firstIndex = periods.findIndex((p) => p.code === first);
  const firstPeriod = periods[firstIndex];
  const lastPeriod = periods.find((p) => p.code === last);
  // Last period: same session, not before the first (S08-04).
  const lastOptions = firstPeriod
    ? periods.filter(
        (p, i) => p.session === firstPeriod.session && i >= firstIndex,
      )
    : periods;
  const validPeriods = Boolean(
    firstPeriod && lastPeriod && lastOptions.includes(lastPeriod),
  );

  function chooseFirst(code: string) {
    setFirst(code);
    const index = periods.findIndex((p) => p.code === code);
    const lastIndex = periods.findIndex((p) => p.code === last);
    if (
      index >= 0 &&
      (lastIndex < index ||
        periods[lastIndex].session !== periods[index].session)
    ) {
      setLast(code);
    }
  }

  function errorFor(field: FieldError['field']) {
    return fieldError?.field === field ? (
      <div className="alert" role="alert">
        {fieldError.message}
      </div>
    ) : null;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFieldError(null);
    setFormError('');
    const fail = (error: FieldError) => setFieldError(error);

    if (!date)
      return fail({ field: 'date', message: 'Choose a booking date.' });
    if (!validPeriods || !firstPeriod || !lastPeriod) {
      return fail({ field: 'periods', message: PERIOD_RULE });
    }
    if (periodStart(date, firstPeriod).getTime() <= Date.now()) {
      return fail({
        field: 'periods',
        message: 'The booking must start in the future.',
      });
    }
    const count = Number(headcount);
    if (
      !headcount.trim() ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > room.capacity
    ) {
      return fail({
        field: 'headcount',
        message: `Enter a whole number from 1 to ${room.capacity}.`,
      });
    }
    const trimmed = purpose.trim();
    if (!trimmed || trimmed.length > 500) {
      return fail({
        field: 'purpose',
        message: 'Enter a purpose of 1–500 characters.',
      });
    }

    const summary = [
      `Request ${room.code} ${room.name}?`,
      `Date: ${showDate(date)}`,
      `Time: ${firstPeriod.start} – ${lastPeriod.end} (UTC+7), ${first} – ${last}`,
      `Headcount: ${count}`,
      `Purpose: ${trimmed}`,
    ].join('\n');
    if (!window.confirm(summary)) return;

    setBusy(true);
    setBlockedError('');
    try {
      await submitBooking({
        resourceId: room.id,
        bookingDate: date,
        firstPeriod: first,
        lastPeriod: last,
        headcount: count,
        purpose: trimmed,
      });
      onSubmitted();
    } catch (failure) {
      // Keep every entered value so the Borrower can correct it (UC-18 E2, E3).
      if (
        failure instanceof ApiError &&
        (failure.status === 409 || failure.status === 403)
      ) {
        setBlockedError(failure.message);
      } else {
        setFormError((failure as Error).message);
      }
      setBusy(false);
    }
  }

  return (
    <div className="columns form-columns">
      <form className="card form-panel" onSubmit={submit} noValidate>
        <h2>Booking details</h2>

        <label className="field">
          Booking date *
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </label>
        {errorFor('date')}

        <div className="input-pair">
          <div className="field">
            <label htmlFor="first-period">First period *</label>
            <select
              id="first-period"
              value={first}
              onChange={(event) => chooseFirst(event.target.value)}
              required
            >
              <option value="">Choose…</option>
              {periods.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code} · {p.start} – {p.end}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="last-period">Last period *</label>
            <select
              id="last-period"
              value={last}
              onChange={(event) => setLast(event.target.value)}
              required
            >
              <option value="">Choose…</option>
              {lastOptions.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code} · {p.start} – {p.end}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="hint" role="status">
          {validPeriods && firstPeriod && lastPeriod
            ? `Reserved interval: ${firstPeriod.start} – ${lastPeriod.end} (UTC+7). Any break between the selected periods is included.`
            : 'Morning: P1 – P4. Afternoon: P5 – P8. One request cannot cross lunch.'}
        </p>
        {errorFor('periods')}

        <label className="field">
          Headcount *
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={room.capacity}
            step={1}
            value={headcount}
            onChange={(event) => setHeadcount(event.target.value)}
            required
          />
          <span className="hint">
            Up to the room capacity of {room.capacity}.
          </span>
        </label>
        {errorFor('headcount')}

        <label className="field">
          Purpose *
          <textarea
            value={purpose}
            onChange={(event) => setPurpose(event.target.value)}
            placeholder="Describe what the room is for"
            maxLength={500}
            required
          />
        </label>
        {errorFor('purpose')}

        {formError && (
          <div className="alert" role="alert">
            {formError}
          </div>
        )}

        <div className="actions equal">
          <button className="btn" type="submit" disabled={busy}>
            Submit request
          </button>
          <button className="btn outline" type="button" onClick={onBack}>
            Back to schedule
          </button>
        </div>
      </form>

      <aside
        className="card form-panel item-summary"
        aria-label="Selected room"
      >
        <h2>Selected room</h2>
        <RoomSummary room={room} />
        <p className="hint">
          A request is Pending until a Resource Manager approves it. Pending
          requests do not reserve the room.
        </p>
        {date === schedule.date && (
          <>
            <h3>Approved on {showDate(schedule.date)}</h3>
            {schedule.bookings.length === 0 ? (
              <p className="hint">No approved bookings.</p>
            ) : (
              <ul aria-label="Occupied intervals">
                {schedule.bookings.map((booking) => (
                  <li key={booking.startAt}>{showInterval(booking)}</li>
                ))}
              </ul>
            )}
          </>
        )}
        {blockedError && (
          <div className="alert" role="alert">
            <strong>Request not submitted</strong>
            <p>{blockedError}</p>
          </div>
        )}
      </aside>
    </div>
  );
}
