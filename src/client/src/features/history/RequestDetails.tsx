import { useEffect, useRef, useState } from 'react';
import { shortId, show } from '../equipment/api';
import {
  actorLabel,
  eventLabel,
  requestHistory,
  stateBadge,
  type RequestDetail,
} from './api';

export function StateBadge({ state }: { state: string | null }) {
  if (!state) return <>–</>;
  const badge = stateBadge(state);
  return <span className={`badge ${badge.tone}`.trim()}>{badge.label}</span>;
}

// S10a Request details and history (Borrower) and the S12 detail (staff), UC-21.
// Reading writes nothing (FR-08-02).
export function RequestDetails({
  id,
  viewer,
  onBack,
}: {
  id: string;
  viewer: 'BORROWER' | 'STAFF';
  onBack: () => void;
}) {
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    requestHistory(id)
      .then(setDetail)
      .catch((failure: Error) => setError(failure.message));
  }, [id]);

  useEffect(() => heading.current?.focus(), [detail]);

  const back = (
    <button type="button" className="btn outline" onClick={onBack}>
      {viewer === 'BORROWER' ? 'Back to my requests' : 'Back to history'}
    </button>
  );

  if (error) {
    return (
      <div className="workspace">
        <div className="alert" role="alert">
          <strong>Could not load the request</strong>
          <p>{error}</p>
        </div>
        <div className="actions">{back}</div>
      </div>
    );
  }
  if (!detail) return <p className="loading">Loading…</p>;

  const { request, events } = detail;
  return (
    <div className="columns detail-columns">
      <section className="card" aria-labelledby="request-detail-title">
        <header className="panel-head">
          <h2 id="request-detail-title" tabIndex={-1} ref={heading}>
            {shortId(request.id)} · {request.resource.code}{' '}
            {request.resource.name}
          </h2>
          <span className="request-head">
            <StateBadge state={request.status} />
            {request.kind === 'EQUIPMENT' && request.overdue && (
              <span className="badge bad">Overdue</span>
            )}
          </span>
        </header>
        <div className="panel-body">
          <p className="muted">
            Purpose: {request.purpose}
            {viewer === 'STAFF' && ` · Borrower: ${request.borrower}`}
          </p>
          <dl className="dates">
            <div>
              <dt>Submitted</dt>
              <dd>{show(request.createdAt)}</dd>
            </div>
            {request.kind === 'EQUIPMENT' ? (
              <>
                <div>
                  <dt>
                    {request.confirmedPickupAt
                      ? 'Confirmed pickup'
                      : 'Proposed pickup'}
                  </dt>
                  <dd>
                    {show(
                      request.confirmedPickupAt ?? request.proposedPickupAt,
                    )}
                  </dd>
                </div>
                {request.collectBefore && (
                  <div className="collect">
                    <dt>Collect before</dt>
                    <dd>{show(request.collectBefore)}</dd>
                  </div>
                )}
                <div>
                  <dt>Return deadline</dt>
                  <dd>{show(request.returnDueAt)}</dd>
                </div>
                {request.handedOverAt && (
                  <div>
                    <dt>Handed over</dt>
                    <dd>{show(request.handedOverAt)}</dd>
                  </div>
                )}
                {request.returnedAt && (
                  <div>
                    <dt>Returned</dt>
                    <dd>{show(request.returnedAt)}</dd>
                  </div>
                )}
              </>
            ) : (
              <>
                <div>
                  <dt>Booking</dt>
                  <dd>
                    {request.bookingDate} · periods {request.firstPeriod}–
                    {request.lastPeriod}
                  </dd>
                </div>
                <div>
                  <dt>Time</dt>
                  <dd>
                    {show(request.startAt)} – {show(request.endAt)}
                  </dd>
                </div>
                <div>
                  <dt>Headcount</dt>
                  <dd>{request.headcount}</dd>
                </div>
              </>
            )}
            {request.decidedAt && (
              <div>
                <dt>Decided</dt>
                <dd>{show(request.decidedAt)}</dd>
              </div>
            )}
          </dl>
          {request.decisionReason && (
            <p className="decision-reason">
              <strong>Decision reason:</strong> {request.decisionReason}
            </p>
          )}
          {request.cancellationReason && (
            <p className="decision-reason">
              <strong>Cancellation reason:</strong> {request.cancellationReason}
            </p>
          )}
        </div>

        <h3 className="panel-subhead">Events (newest first)</h3>
        <div
          className="scroll-panel"
          role="region"
          aria-label="Request events"
          tabIndex={0}
        >
          <table className="catalog-table history-table">
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Event</th>
                <th scope="col">Status after</th>
                <th scope="col">Actor</th>
                <th scope="col">Reason</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td>{show(event.occurredAt)}</td>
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
          {events.length === 0 && (
            <p className="empty">No events are recorded for this request.</p>
          )}
        </div>
      </section>

      <aside className="card panel-body detail-aside">
        {viewer === 'BORROWER' ? (
          <div className="notice">
            <strong>Viewer-safe history</strong>
            <p>
              Only your request events and their reasons are shown. Staff appear
              by role, and internal notes are not shown.
            </p>
          </div>
        ) : (
          <div className="notice">
            <strong>Read-only history</strong>
            <p>
              Events cannot be edited or deleted. Opening this page records
              nothing.
            </p>
          </div>
        )}
        <div className="actions">{back}</div>
      </aside>
    </div>
  );
}
