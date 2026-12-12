import { useCallback, useEffect, useState } from 'react';
import {
  collectBeforePreview,
  decideRequest,
  listRequests,
  shortId,
  show,
  toIso,
  toUtc7Input,
  type EquipmentRequest,
} from './api';

function occupancyLabel(occupancy?: string | null): string {
  if (occupancy === 'ON_LOAN') return 'On loan';
  if (occupancy === 'APPROVED') return 'Reserved';
  return 'Not reserved';
}

// S05 Equipment requests: the Pending queue, oldest first (screen specification 6.2.3).
export function StaffEquipmentRequests() {
  const [requests, setRequests] = useState<EquipmentRequest[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(() => {
    listRequests()
      .then((loaded) => {
        setRequests(loaded);
        setSelectedId((current) =>
          current && loaded.some((item) => item.id === current)
            ? current
            : (loaded[0]?.id ?? null),
        );
        setError('');
      })
      .catch((failure: Error) => setError(failure.message));
  }, []);

  useEffect(load, [load]);

  // A failed reload is shown as a failure, never as an empty or stale-but-fine list (S05-01).
  if (error) {
    return (
      <div className="alert" role="alert">
        <strong>Could not load equipment requests</strong>
        <p>{error}</p>
      </div>
    );
  }
  if (!requests) return <p className="loading">Loading…</p>;

  if (requests.length === 0) {
    return (
      <div className="stack">
        {notice && (
          <div className="notice" role="status">
            {notice}
          </div>
        )}
        <section className="card">
          <h2>Pending requests</h2>
          <p className="empty">No requests to display.</p>
        </section>
      </div>
    );
  }

  const selected =
    requests.find((item) => item.id === selectedId) ?? requests[0];
  const inService = selected.itemStatus === 'IN_SERVICE';
  const occupied = Boolean(selected.itemOccupancy);

  return (
    <div className="stack">
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}

      <div className="columns">
        <section className="card">
          <h2>Pending requests</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Request / Borrower</th>
                  <th>Equipment / Purpose</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => {
                  const isSelected = request.id === selected.id;
                  return (
                    <tr
                      key={request.id}
                      className={isSelected ? 'selected' : undefined}
                    >
                      <td>
                        <div className="cell-stack">
                          <span>
                            <strong>{shortId(request.id)}</strong> ·{' '}
                            {request.borrower}
                          </span>
                          <span className="hint">
                            Return {show(request.returnDueAt)}
                          </span>
                          <button
                            type="button"
                            className="btn outline small"
                            aria-pressed={isSelected}
                            onClick={() => {
                              setSelectedId(request.id);
                              setNotice('');
                            }}
                          >
                            Review request
                          </button>
                        </div>
                      </td>
                      <td>
                        <div className="cell-stack">
                          <strong>
                            {request.item.code} {request.item.name}
                          </strong>
                          <span className="hint">{request.purpose}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="hint">
            Approval reserves the item and rejects competing Pending requests
            for the same item.
          </p>

          <hr className="divider" />

          <h3>
            Selected item: {selected.item.code} {selected.item.name}
          </h3>
          <div className="facts">
            <div className="fact">
              <span>Operational status</span>
              <strong className={inService ? 'good' : 'warn'}>
                {inService ? 'In service' : 'Out of service'}
              </strong>
            </div>
            <div className="fact">
              <span>Occupancy</span>
              <strong className={occupied ? 'warn' : 'good'}>
                {occupancyLabel(selected.itemOccupancy)}
              </strong>
            </div>
          </div>
        </section>

        <ReviewPanel
          key={`${selected.id}-${selected.version}`}
          request={selected}
          onDecided={(message) => {
            setNotice(message);
            load();
          }}
        />
      </div>
    </div>
  );
}

function ReviewPanel({
  request,
  onDecided,
}: {
  request: EquipmentRequest;
  onDecided: (message: string) => void;
}) {
  const [pickup, setPickup] = useState(() =>
    toUtc7Input(request.proposedPickupAt),
  );
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const previewIso = collectBeforePreview(pickup, request.returnDueAt);

  async function decide(decision: 'APPROVE' | 'REJECT') {
    setError('');
    if (decision === 'APPROVE') {
      const pickupIso = toIso(pickup);
      if (!pickupIso) {
        setError('Enter a valid confirmed pickup date and time.');
        return;
      }
      if (new Date(pickupIso).getTime() <= Date.now()) {
        setError('Confirmed pickup must be in the future.');
        return;
      }
      if (
        new Date(pickupIso).getTime() >= new Date(request.returnDueAt).getTime()
      ) {
        setError('Confirmed pickup must be before the return deadline.');
        return;
      }
    } else {
      const trimmed = reason.trim();
      if (!trimmed || trimmed.length > 500) {
        setError('Enter a rejection reason of 1–500 characters.');
        return;
      }
    }

    const prompt =
      decision === 'APPROVE'
        ? `Approve ${shortId(request.id)} and reserve ${request.item.code} ${request.item.name} for ${request.borrower}? Competing Pending requests for this item will be auto-rejected.`
        : `Reject ${shortId(request.id)} from ${request.borrower}?`;
    if (!window.confirm(prompt)) return;

    setBusy(true);
    try {
      await decideRequest(request.id, {
        decision,
        expectedVersion: request.version,
        ...(decision === 'APPROVE'
          ? { confirmedPickupAt: toIso(pickup) }
          : { reason: reason.trim() }),
      });
      onDecided(
        decision === 'APPROVE'
          ? `Approved ${shortId(request.id)} and reserved ${request.item.code} ${request.item.name}.`
          : `Rejected ${shortId(request.id)}.`,
      );
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <aside className="card" aria-label="Review selected request">
      <h2>Review selected request</h2>
      <div className="badges">
        <span className="badge warn">Pending</span>
      </div>

      <div className="fact">
        <span>Proposed pickup</span>
        <strong>{show(request.proposedPickupAt)}</strong>
      </div>

      <label className="field">
        Confirmed pickup *
        <input
          type="datetime-local"
          value={pickup}
          onChange={(event) => setPickup(event.target.value)}
          required
        />
      </label>

      <div className="fact">
        <span>Return deadline (read-only)</span>
        <strong>{show(request.returnDueAt)}</strong>
      </div>

      <div className="fact">
        <span>Collect before (preview)</span>
        <strong className="good">{show(previewIso)}</strong>
        <p className="hint">
          Recalculated from the selected pickup on approval.
        </p>
      </div>

      <label className="field">
        Rejection reason * when rejecting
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

      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}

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
    </aside>
  );
}
