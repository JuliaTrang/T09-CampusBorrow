import { useCallback, useEffect, useState } from 'react';
import {
  decideRequest,
  listRequests,
  show,
  toIso,
  type EquipmentRequest,
} from './api';

// S05 Equipment requests: the Pending queue, oldest first.
export function StaffEquipmentRequests() {
  const [requests, setRequests] = useState<EquipmentRequest[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    listRequests()
      .then((loaded) => {
        setRequests(loaded);
        setError('');
      })
      .catch((failure: Error) => setError(failure.message));
  }, []);
  useEffect(load, [load]);

  // A failed reload is shown as a failure, never as an empty or stale-but-fine list (S05-01).
  if (error) return <p role="alert">{error}</p>;
  if (!requests) return <p>Loading…</p>;
  if (requests.length === 0) return <p>No requests to display.</p>;

  return (
    <div className="stack">
      {requests.map((request) => (
        <Decision
          key={`${request.id}-${request.version}`}
          request={request}
          onDone={load}
        />
      ))}
    </div>
  );
}

function Decision({
  request,
  onDone,
}: {
  request: EquipmentRequest;
  onDone: () => void;
}) {
  // Default to the Borrower's proposal, as local datetime text for the input.
  const proposed = new Date(request.proposedPickupAt);
  const [pickup, setPickup] = useState(
    new Date(proposed.getTime() - proposed.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16),
  );
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function decide(decision: 'APPROVE' | 'REJECT') {
    if (decision === 'REJECT' && !reason.trim()) {
      setError('Enter a rejection reason of 1–500 characters.');
      return;
    }
    if (
      !window.confirm(
        `${decision === 'APPROVE' ? 'Approve' : 'Reject'} this request?`,
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      await decideRequest(request.id, {
        decision,
        expectedVersion: request.version,
        ...(decision === 'APPROVE'
          ? { confirmedPickupAt: toIso(pickup) }
          : { reason }),
      });
      onDone();
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  const occupancy = request.itemOccupancy
    ? request.itemOccupancy === 'ON_LOAN'
      ? 'On loan'
      : 'Reserved'
    : 'Not reserved';

  return (
    <article className="card stack">
      <h2>
        {request.item.code} – {request.item.name}
      </h2>
      <p>
        Borrower: {request.borrower} · Purpose: {request.purpose}
      </p>
      <p>
        Proposed pickup: {show(request.proposedPickupAt)} · Return deadline:{' '}
        {show(request.returnDueAt)}
      </p>
      <p>
        Item:{' '}
        {request.itemStatus === 'IN_SERVICE' ? 'In service' : 'Out of service'}{' '}
        · {occupancy}
      </p>
      <label>
        Confirmed pickup
        <input
          type="datetime-local"
          value={pickup}
          onChange={(event) => setPickup(event.target.value)}
        />
      </label>
      <label>
        Rejection reason (required to reject)
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={500}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        <button disabled={busy} onClick={() => decide('APPROVE')}>
          Approve
        </button>
        <button disabled={busy} onClick={() => decide('REJECT')}>
          Reject
        </button>
      </div>
    </article>
  );
}
