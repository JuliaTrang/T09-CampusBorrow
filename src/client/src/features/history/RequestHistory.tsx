import { useEffect, useState } from 'react';
import { shortId, show } from '../equipment/api';
import {
  actorLabel,
  eventLabel,
  listHistory,
  type HistoryEvent,
  type HistoryPage,
} from './api';
import { RequestDetails, StateBadge } from './RequestDetails';

const REQUEST_TARGETS = ['EQUIPMENT_REQUEST', 'ROOM_BOOKING'];

function Target({
  event,
  onOpen,
}: {
  event: HistoryEvent;
  onOpen: (id: string) => void;
}) {
  if (REQUEST_TARGETS.includes(event.targetType)) {
    return (
      <button
        type="button"
        className="link-button resource-code"
        aria-label={`Open request ${shortId(event.targetId)}`}
        onClick={() => onOpen(event.targetId)}
      >
        {shortId(event.targetId)}
      </button>
    );
  }
  if (event.targetType === 'ACCOUNT') {
    return <>Account {event.targetName ?? shortId(event.targetId)}</>;
  }
  return <>–</>;
}

// S12 Request history for RMs and Admins (UC-21); the server scopes the rows.
export function RequestHistory({ isAdmin }: { isAdmin: boolean }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<HistoryPage | null>(null);
  const [error, setError] = useState('');
  const [opened, setOpened] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    listHistory(page)
      .then((loaded) => {
        if (!current) return;
        setData(loaded);
        setError('');
      })
      // A failed read is reported, never shown as an empty list (UC-21 E5).
      .catch((failure: Error) => current && setError(failure.message));
    return () => {
      current = false;
    };
  }, [page, attempt]);

  if (opened) {
    return (
      <RequestDetails
        id={opened}
        viewer="STAFF"
        onBack={() => setOpened(null)}
      />
    );
  }

  if (error) {
    return (
      <div className="alert" role="alert">
        <strong>Could not load history</strong>
        <p>{error}</p>
        <button
          type="button"
          className="btn outline small"
          onClick={() => {
            setError('');
            setData(null);
            setAttempt(attempt + 1);
          }}
        >
          Retry
        </button>
      </div>
    );
  }
  if (!data) return <p className="loading">Loading…</p>;

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return (
    <section className="card catalogue" aria-labelledby="history-title">
      <header className="panel-head">
        <h2 id="history-title">Events (newest first)</h2>
        <span className="muted" role="status">
          {data.total} events · page {data.page} of {pages}
        </span>
      </header>
      {data.items.length === 0 ? (
        <p className="empty">No events are recorded yet.</p>
      ) : (
        <div
          className="scroll-panel"
          role="region"
          aria-label="History events"
          tabIndex={0}
        >
          <table className="catalog-table history-table">
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Request</th>
                <th scope="col">Resource</th>
                <th scope="col">Event</th>
                <th scope="col">Status after</th>
                <th scope="col">Actor</th>
                <th scope="col">Reason</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((event) => (
                <tr key={event.id}>
                  <td>{show(event.occurredAt)}</td>
                  <td>
                    <Target event={event} onOpen={setOpened} />
                  </td>
                  <td>
                    {event.resource
                      ? `${event.resource.code} ${event.resource.name}`
                      : '–'}
                  </td>
                  <td>{eventLabel(event)}</td>
                  <td>
                    <StateBadge state={event.toState} />
                  </td>
                  <td>{actorLabel(event.actor)}</td>
                  <td>{event.reason ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <footer className="panel-foot history-foot">
        <p className="hint">
          {isAdmin
            ? 'Admins see every event, including account administration.'
            : 'Resource Managers see operational history for all resources. Admin-only account events are not shown.'}{' '}
          Opening history records nothing.
        </p>
        <div className="actions">
          <button
            type="button"
            className="btn outline"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous page
          </button>
          <button
            type="button"
            className="btn outline"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Next page
          </button>
        </div>
      </footer>
    </section>
  );
}
