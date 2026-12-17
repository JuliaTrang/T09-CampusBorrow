import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Role } from '../auth/api';
import {
  ApiError,
  changePickup,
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

// S05 Equipment requests: the Pending queue, oldest first (screen specification 6.2.3),
// and for the Resource Manager the uncollected reservations whose pickup can change (S05-06).
export function StaffEquipmentRequests({ role }: { role: Role }) {
  const [requests, setRequests] = useState<EquipmentRequest[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<ReactNode>(null);

  // Reloads can overlap (e.g. a 409 reload, then a quick retry); only the newest one may update the list.
  const latestLoad = useRef(0);
  const load = useCallback(() => {
    const call = ++latestLoad.current;
    listRequests()
      .then((loaded) => {
        if (call !== latestLoad.current) return;
        setRequests(loaded);
        setError('');
      })
      .catch((failure: Error) => {
        if (call === latestLoad.current) setError(failure.message);
      });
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

  const queue = requests.filter(
    (request) =>
      request.status === 'PENDING' ||
      (role === 'RESOURCE_MANAGER' && request.status === 'APPROVED'),
  );
  const selected =
    queue.find((request) => request.id === selectedId) ?? queue[0];

  return (
    <div className="workspace">
      {notice}
      <div className="columns staff-columns">
        <section className="card queue-panel" aria-labelledby="queue-title">
          <header className="panel-head">
            <h2 id="queue-title">Request queue</h2>
            <span className="muted">{queue.length} requests</span>
          </header>
          {queue.length === 0 ? (
            <p className="empty">No requests to display.</p>
          ) : (
            <ul
              className="scroll-panel queue-list"
              aria-label="Request queue"
              tabIndex={0}
            >
              {queue.map((request) => (
                <li key={request.id}>
                  <button
                    type="button"
                    className="queue-row"
                    aria-pressed={request.id === selected?.id}
                    onClick={() => {
                      setSelectedId(request.id);
                      setNotice(null);
                    }}
                  >
                    <span className="queue-main">
                      <RequestState request={request} />
                      <strong>
                        {request.item.code} · {request.item.name}
                      </strong>
                      <span className="muted">
                        {request.borrower} · {shortId(request.id)}
                      </span>
                    </span>
                    <span className="queue-dates">
                      <span>
                        <span className="muted">Pickup</span>{' '}
                        {show(
                          request.confirmedPickupAt ?? request.proposedPickupAt,
                        )}
                      </span>
                      <span>
                        <span className="muted">Return</span>{' '}
                        {show(request.returnDueAt)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {selected &&
          (selected.status === 'PENDING' ? (
            <ReviewPanel
              key={`${selected.id}-${selected.version}`}
              request={selected}
              onDecided={(result) => {
                setNotice(result);
                setSelectedId(null);
                load();
              }}
            />
          ) : (
            <section className="card detail-panel" aria-label="Change pickup">
              <header className="panel-head">
                <h2>Change pickup (RM only)</h2>
                <RequestState request={selected} />
              </header>
              <ChangePickupForm
                key={`${selected.id}-${selected.version}`}
                request={selected}
                onResult={(result) => {
                  setNotice(result);
                  load();
                }}
              />
            </section>
          ))}
      </div>
    </div>
  );
}

function RequestState({ request }: { request: EquipmentRequest }) {
  return request.status === 'PENDING' ? (
    <span className="badge warn">Pending</span>
  ) : (
    <span className="badge">Approved</span>
  );
}

function SelectedItem({ request }: { request: EquipmentRequest }) {
  const inService = request.itemStatus === 'IN_SERVICE';

  return (
    <>
      <div className="detail-title">
        <h3>
          {request.item.name} <span className="muted">{request.item.code}</span>
        </h3>
        <p>
          <strong>Borrower:</strong> {request.borrower}{' '}
          <span className="muted">· {shortId(request.id)}</span>
        </p>
        <p>
          <strong>Purpose:</strong> {request.purpose}
        </p>
      </div>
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
          <dt>Occupancy</dt>
          <dd>
            <span
              className={`badge ${request.itemOccupancy ? 'warn' : 'neutral'}`}
            >
              {occupancyLabel(request.itemOccupancy)}
            </span>
          </dd>
        </div>
      </dl>
    </>
  );
}

function ReviewPanel({
  request,
  onDecided,
}: {
  request: EquipmentRequest;
  onDecided: (result: ReactNode) => void;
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
        <div className="notice success" role="status">
          {decision === 'APPROVE'
            ? `Approved ${shortId(request.id)} and reserved ${request.item.code} ${request.item.name}.`
            : `Rejected ${shortId(request.id)}.`}
        </div>,
      );
    } catch (failure) {
      // 409: decided or changed by someone else meanwhile; reload to show its current state.
      if (failure instanceof ApiError && failure.status === 409) {
        // Approve can 409 while the request stays Pending (item not reservable); keep the panel usable.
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
    <aside className="card detail-panel" aria-label="Review selected request">
      <header className="panel-head">
        <h2>Review selected request</h2>
        <RequestState request={request} />
      </header>
      <div className="panel-body scroll-panel">
        <SelectedItem request={request} />

        <dl className="dates">
          <div>
            <dt>Proposed pickup</dt>
            <dd>{show(request.proposedPickupAt)}</dd>
          </div>
          <div className="collect">
            <dt>Collect before (preview)</dt>
            <dd>{show(previewIso)}</dd>
          </div>
          <div>
            <dt>Return deadline (read-only)</dt>
            <dd>{show(request.returnDueAt)}</dd>
          </div>
        </dl>

        <label className="field">
          Confirmed pickup *
          <input
            type="datetime-local"
            value={pickup}
            onChange={(event) => setPickup(event.target.value)}
            required
          />
          <span className="hint">
            Recalculated from the selected pickup on approval.
          </span>
        </label>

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
      </div>

      <footer className="panel-foot">
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        <p className="hint">
          Approval reserves the item and rejects competing Pending requests for
          the same item.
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

// S05-06 Change pickup: RM only, Approved and uncollected, replacement > now and < return deadline.
function ChangePickupForm({
  request,
  onResult,
}: {
  request: EquipmentRequest;
  onResult: (result: ReactNode) => void;
}) {
  const [pickup, setPickup] = useState(() =>
    toUtc7Input(request.confirmedPickupAt ?? request.proposedPickupAt),
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const previewIso = collectBeforePreview(pickup, request.returnDueAt);
  const label = `${request.item.code} ${request.item.name}`;

  async function change() {
    setError('');
    const pickupIso = toIso(pickup);
    if (!pickupIso) {
      setError('Enter a valid new pickup date and time.');
      return;
    }
    if (new Date(pickupIso).getTime() <= Date.now()) {
      setError('New pickup must be in the future.');
      return;
    }
    if (
      new Date(pickupIso).getTime() >= new Date(request.returnDueAt).getTime()
    ) {
      setError('New pickup must be before the return deadline.');
      return;
    }
    if (
      !window.confirm(
        `Change the pickup of ${shortId(request.id)} ${label} for ${request.borrower} to ${show(pickupIso)} (UTC+7)? The reservation is kept.`,
      )
    ) {
      return;
    }

    setBusy(true);
    try {
      const changed = await changePickup(request.id, {
        newPickupAt: pickupIso,
        expectedVersion: request.version,
      });
      onResult(
        <div className="notice success" role="status">
          <strong>Pickup changed · {label} · Approved</strong>
          <p>
            Confirmed pickup: {show(changed.confirmedPickupAt)} · Collect
            before: {show(changed.collectBefore)} · Return deadline:{' '}
            {show(changed.returnDueAt)}. The existing reservation is retained.
          </p>
        </div>,
      );
    } catch (failure) {
      // 409: the request changed or expired meanwhile; reload to show its current state.
      if (failure instanceof ApiError && failure.status === 409) {
        // If the reload returns the same version, this form stays mounted; keep it usable.
        setBusy(false);
        onResult(
          <div className="alert" role="alert">
            <strong>Pickup not changed</strong>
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
    <>
      <div className="panel-body scroll-panel">
        <SelectedItem request={request} />
        <dl className="dates">
          <div>
            <dt>Confirmed pickup</dt>
            <dd>{show(request.confirmedPickupAt)}</dd>
          </div>
          <div className="collect">
            <dt>Collect before</dt>
            <dd>{show(request.collectBefore)}</dd>
          </div>
          <div>
            <dt>Return deadline</dt>
            <dd>{show(request.returnDueAt)}</dd>
          </div>
        </dl>
        <p className="hint">
          Proposed pickup: {show(request.proposedPickupAt)}
        </p>
        <label className="field">
          New confirmed pickup *
          <input
            type="datetime-local"
            value={pickup}
            onChange={(event) => setPickup(event.target.value)}
            required
          />
        </label>
        <div className="collect pickup-preview">
          <span>Collect before (preview)</span>
          <strong>{show(previewIso)}</strong>
          <p className="hint">
            Earlier of pickup + 24 hours and return deadline. Admin and Borrower
            cannot change pickup.
          </p>
        </div>
      </div>

      <footer className="panel-foot">
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        <p className="hint">
          Only while Approved, uncollected and not expired. Replacement must be
          in the future and before return.
        </p>
        <div className="actions">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={change}
          >
            Change pickup
          </button>
        </div>
      </footer>
    </>
  );
}
