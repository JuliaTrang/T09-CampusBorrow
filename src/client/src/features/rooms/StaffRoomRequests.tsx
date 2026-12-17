import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, shortId } from '../equipment/api';
import {
  decideBooking,
  listBookings,
  showDate,
  showInterval,
  type RoomBooking,
} from './api';

// S09 Room requests (screen specification 6.2.6): the Pending queue, oldest first.
// Unlike equipment, approving one request never rejects the others (FR-07-03).
export function StaffRoomRequests() {
  const [bookings, setBookings] = useState<RoomBooking[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<ReactNode>(null);

  // Reloads can overlap; only the newest one may update the list.
  const latestLoad = useRef(0);
  const load = useCallback(() => {
    const call = ++latestLoad.current;
    listBookings()
      .then((loaded) => {
        if (call !== latestLoad.current) return;
        setBookings(loaded);
        setError('');
      })
      .catch((failure: Error) => {
        if (call === latestLoad.current) setError(failure.message);
      });
  }, []);

  useEffect(load, [load]);

  // A failed load is shown as a failure, never as an empty queue (S09-01).
  if (error) {
    return (
      <div className="alert" role="alert">
        <strong>Could not load room requests</strong>
        <p>{error}</p>
      </div>
    );
  }
  if (!bookings) return <p className="loading">Loading…</p>;

  const selected =
    bookings.find((booking) => booking.id === selectedId) ?? bookings[0];

  return (
    <div className="workspace">
      {notice}
      <div className="columns staff-columns">
        <section
          className="card queue-panel"
          aria-labelledby="room-queue-title"
        >
          <header className="panel-head">
            <h2 id="room-queue-title">Pending room requests</h2>
            <span className="muted">{bookings.length} requests</span>
          </header>
          {bookings.length === 0 ? (
            <p className="empty">No room requests to review.</p>
          ) : (
            <ul
              className="scroll-panel queue-list"
              aria-label="Room request queue"
              tabIndex={0}
            >
              {bookings.map((booking) => (
                <li key={booking.id}>
                  <button
                    type="button"
                    className="queue-row"
                    aria-pressed={booking.id === selected?.id}
                    onClick={() => {
                      setSelectedId(booking.id);
                      setNotice(null);
                    }}
                  >
                    <span className="queue-main">
                      <span className="badge warn">Pending</span>
                      <strong>
                        {booking.room.code} · {booking.room.name}
                      </strong>
                      <span className="muted">
                        {booking.borrower} · {shortId(booking.id)}
                      </span>
                    </span>
                    <span className="queue-dates">
                      <span>{showDate(booking.bookingDate)}</span>
                      <span>{showInterval(booking)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {selected && (
          <ReviewPanel
            key={`${selected.id}-${selected.version}`}
            booking={selected}
            onDecided={(result) => {
              setNotice(result);
              setSelectedId(null);
              load();
            }}
          />
        )}
      </div>
    </div>
  );
}

function ReviewPanel({
  booking,
  onDecided,
}: {
  booking: RoomBooking;
  onDecided: (result: ReactNode) => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inService = booking.roomStatus === 'IN_SERVICE';
  const hidden = booking.roomVisibility === 'HIDDEN';
  const room = `${booking.room.code} ${booking.room.name}`;

  async function decide(decision: 'APPROVE' | 'REJECT') {
    setError('');
    const trimmed = reason.trim();
    if (decision === 'REJECT' && (!trimmed || trimmed.length > 500)) {
      setError('Enter a rejection reason of 1–500 characters.');
      return;
    }
    const prompt =
      decision === 'APPROVE'
        ? `Approve ${shortId(booking.id)} and reserve ${room} on ${showDate(booking.bookingDate)}, ${showInterval(booking)} for ${booking.borrower}? Other Pending requests stay Pending.`
        : `Reject ${shortId(booking.id)} from ${booking.borrower}?`;
    if (!window.confirm(prompt)) return;

    setBusy(true);
    try {
      await decideBooking(booking.id, {
        decision,
        expectedVersion: booking.version,
        // The room as reviewed here; an edit since the list loaded is a 409 (FR-07-04).
        ...(decision === 'APPROVE'
          ? { expectedRoomVersion: booking.roomVersion }
          : { reason: trimmed }),
      });
      onDecided(
        <div className="notice success" role="status">
          {decision === 'APPROVE'
            ? `Approved ${shortId(booking.id)} and reserved ${room}.`
            : `Rejected ${shortId(booking.id)}.`}
        </div>,
      );
    } catch (failure) {
      // 409: overlap, a failed recheck (such as a room edited since the list
      // loaded) or a decision by someone else; the booking stays as the server
      // has it, so reload and show its current state (S09-06).
      if (failure instanceof ApiError && failure.status === 409) {
        setBusy(false);
        onDecided(
          <div className="alert" role="alert">
            <strong>
              {decision === 'APPROVE' ? 'Not approved' : 'Not rejected'}
            </strong>
            <p>{failure.message} The list has been reloaded.</p>
          </div>,
        );
        return;
      }
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <aside
      className="card detail-panel"
      aria-label="Review selected room request"
    >
      <header className="panel-head">
        <h2>Review selected request</h2>
        <span className="badge warn">Pending</span>
      </header>
      <div className="panel-body scroll-panel">
        <div className="detail-title">
          <h3>
            {booking.room.name}{' '}
            <span className="muted">{booking.room.code}</span>
          </h3>
          <p>
            <strong>Requester:</strong> {booking.borrower}{' '}
            <span className="muted">· {shortId(booking.id)}</span>
          </p>
          <p>
            <strong>Purpose:</strong> {booking.purpose}
          </p>
        </div>
        <dl className="dates">
          <div>
            <dt>Date</dt>
            <dd>{showDate(booking.bookingDate)}</dd>
          </div>
          <div>
            <dt>Time (UTC+7)</dt>
            <dd>{showInterval(booking)}</dd>
          </div>
          <div>
            <dt>Headcount / capacity</dt>
            <dd>
              {booking.headcount} / {booking.roomCapacity}
            </dd>
          </div>
        </dl>
        <dl className="item-state">
          <div>
            <dt>Operational status</dt>
            <dd>
              <span className={`badge ${inService ? 'neutral' : 'oos'}`}>
                {inService ? 'In service' : 'Out of service'}
              </span>
            </dd>
          </div>
          <div>
            <dt>Availability</dt>
            <dd>
              <span
                className={`badge ${booking.overlapsApproved ? 'warn' : 'neutral'}`}
              >
                {booking.overlapsApproved
                  ? 'Overlaps an approved booking'
                  : 'No approved overlap'}
              </span>
            </dd>
          </div>
        </dl>
        {hidden && (
          <p className="hint">This room is hidden and cannot be approved.</p>
        )}

        <label className="field">
          <span>
            Rejection reason <span className="tag">Required</span> when
            rejecting
          </span>
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain why the request is rejected"
            maxLength={500}
          />
          <span className="hint">
            Enter 1–500 characters after trimming. The Borrower will see this
            reason.
          </span>
        </label>
      </div>

      <footer className="panel-foot">
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        <p className="hint">
          Approval rechecks the start time, room edits, room status, capacity
          and approved overlaps. Adjacent bookings are allowed.
        </p>
        <div className="actions">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => decide('APPROVE')}
          >
            Approve and reserve
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={busy}
            onClick={() => decide('REJECT')}
          >
            Reject
          </button>
        </div>
      </footer>
    </aside>
  );
}
