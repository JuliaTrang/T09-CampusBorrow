import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { ApiError, shortId } from '../equipment/api';
import {
  cancelBooking,
  listBookings,
  showDate,
  showInterval,
  type RoomBooking,
} from './api';

function bookingBadge(status: string): { label: string; tone: string } {
  switch (status) {
    case 'PENDING':
      return { label: 'Pending', tone: 'warn' };
    case 'APPROVED':
      return { label: 'Approved', tone: '' };
    case 'REJECTED':
      return { label: 'Rejected', tone: 'bad' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'muted' };
    default:
      return { label: status, tone: 'muted' };
  }
}

// Pending or Approved, and only before the start (FR-07-05); the server rechecks.
const cancellable = (booking: RoomBooking) =>
  (booking.status === 'PENDING' || booking.status === 'APPROVED') &&
  new Date(booking.startAt).getTime() > Date.now();

type Message = { tone: 'success' | 'error'; title: string; text: string };

// Room part of S10 My requests (UC-20, UC-21).
export function MyRoomBookings({
  notice,
  onOpenHistory,
}: {
  notice?: string;
  onOpenHistory?: (id: string) => void;
}) {
  const [bookings, setBookings] = useState<RoomBooking[] | null>(null);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState<RoomBooking | null>(null);
  const [message, setMessage] = useState<Message | null>(null);

  const load = useCallback(() => {
    listBookings()
      .then((loaded) => {
        setBookings(loaded);
        setError('');
      })
      .catch((failure: Error) => setError(failure.message));
  }, []);

  useEffect(load, [load]);

  return (
    <div className="workspace">
      {notice && !message && (
        <div className="notice success" role="status">
          <strong>Request submitted</strong>
          <p>{notice}</p>
        </div>
      )}
      {message &&
        (message.tone === 'success' ? (
          <div className="notice success" role="status">
            <strong>{message.title}</strong>
            <p>{message.text}</p>
          </div>
        ) : (
          <div className="alert" role="alert">
            <strong>{message.title}</strong>
            <p>{message.text}</p>
          </div>
        ))}

      {error ? (
        <div className="alert" role="alert">
          <strong>Could not load room bookings</strong>
          <p>{error}</p>
        </div>
      ) : !bookings ? (
        <p className="loading">Loading…</p>
      ) : bookings.length === 0 ? (
        <section className="card">
          <h2>Room bookings</h2>
          <p className="empty">You have no room bookings.</p>
        </section>
      ) : (
        <div
          className={`columns ${cancelling ? 'cancel-columns' : 'single-column'}`}
        >
          <section
            className="card requests-panel"
            aria-labelledby="my-bookings-title"
          >
            <header className="panel-head">
              <h2 id="my-bookings-title">Room bookings</h2>
              <span className="muted">{bookings.length} bookings</span>
            </header>
            <div
              className="scroll-panel request-list"
              role="region"
              aria-label="Room booking list"
              tabIndex={0}
            >
              {bookings.map((booking) => {
                const badge = bookingBadge(booking.status);
                const selected = cancelling?.id === booking.id;
                return (
                  <article
                    className={`request-item ${selected ? 'selected' : ''}`.trim()}
                    key={booking.id}
                  >
                    <div className="request-head">
                      <span className={`badge ${badge.tone}`.trim()}>
                        {badge.label}
                      </span>
                      <h3>
                        {booking.room.name}{' '}
                        <span className="muted">{booking.room.code}</span>
                      </h3>
                      <span className="resource-code">
                        {shortId(booking.id)}
                      </span>
                      {onOpenHistory && (
                        <button
                          type="button"
                          className="btn outline"
                          aria-label={`View history of ${booking.room.name} ${shortId(booking.id)}`}
                          onClick={() => onOpenHistory(booking.id)}
                        >
                          View history
                        </button>
                      )}
                      {cancellable(booking) && (
                        <button
                          type="button"
                          className="btn danger"
                          aria-expanded={selected}
                          aria-controls={
                            selected ? 'cancel-booking-panel' : undefined
                          }
                          onClick={() => {
                            setCancelling(booking);
                            setMessage(null);
                          }}
                        >
                          Cancel booking
                        </button>
                      )}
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
                        <dt>Headcount</dt>
                        <dd>{booking.headcount}</dd>
                      </div>
                    </dl>
                    <p className="hint">{booking.purpose}</p>
                    {booking.status === 'PENDING' && (
                      <p className="hint">
                        Pending requests do not reserve the room until a
                        Resource Manager approves them.
                      </p>
                    )}
                    {booking.status === 'REJECTED' &&
                      booking.decisionReason && (
                        <p className="decision-reason">
                          <strong>Decision reason:</strong>{' '}
                          {booking.decisionReason}
                        </p>
                      )}
                    {booking.status === 'CANCELLED' &&
                      booking.cancellationReason && (
                        <p className="decision-reason">
                          <strong>Cancellation reason:</strong>{' '}
                          {booking.cancellationReason}
                        </p>
                      )}
                  </article>
                );
              })}
            </div>
          </section>

          {cancelling && (
            <CancelBookingPanel
              key={cancelling.id}
              booking={cancelling}
              onBack={() => setCancelling(null)}
              onDone={(result) => {
                setCancelling(null);
                setMessage(result);
                load();
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

// UC-20 confirmation; the reason is optional (FR-07-05).
function CancelBookingPanel({
  booking,
  onBack,
  onDone,
}: {
  booking: RoomBooking;
  onBack: () => void;
  onDone: (result: Message) => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const label = `${shortId(booking.id)} ${booking.room.code} ${booking.room.name}`;
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length > 500) {
      setError('Enter at most 500 characters, or leave the reason blank.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await cancelBooking(booking.id, trimmed || undefined);
      onDone({
        tone: 'success',
        title: 'Booking cancelled',
        text:
          booking.status === 'APPROVED'
            ? `${label} is Cancelled and the room interval is released.`
            : `${label} is Cancelled.`,
      });
    } catch (failure) {
      // 409: the booking started or changed meanwhile; show the reloaded list.
      if (failure instanceof ApiError && failure.status === 409) {
        onDone({
          tone: 'error',
          title: 'Booking not cancelled',
          text: `${failure.message} The list has been reloaded.`,
        });
        return;
      }
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <form
      id="cancel-booking-panel"
      className="card form-panel"
      aria-label="Confirm booking cancellation"
      onSubmit={confirm}
      noValidate
    >
      <h2 tabIndex={-1} ref={heading}>
        Confirm cancellation
      </h2>
      <p className="muted">{label}</p>
      <p>
        {showDate(booking.bookingDate)} · {showInterval(booking)}
      </p>
      <div className="notice warn">
        <strong>Cancellation window</strong>
        <p>Cancellation is only possible before the booking starts.</p>
      </div>
      <label className="field">
        <span>
          Cancellation reason <span className="tag">Optional</span>
        </span>
        <textarea
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setError('');
          }}
          placeholder="Add a reason"
          maxLength={500}
        />
        <span className="hint">At most 500 characters after trimming.</span>
      </label>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      <div className="actions">
        <button
          type="button"
          className="btn outline"
          onClick={onBack}
          disabled={busy}
        >
          Back
        </button>
        <button type="submit" className="btn danger" disabled={busy}>
          Confirm cancellation
        </button>
      </div>
    </form>
  );
}
