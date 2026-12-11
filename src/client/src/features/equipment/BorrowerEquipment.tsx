import { useEffect, useState, type FormEvent } from 'react';
import {
  ApiError,
  listItems,
  listRequests,
  shortId,
  show,
  submitRequest,
  toIso,
  type EquipmentRequest,
  type Item,
} from './api';

// Equipment part of S03 Catalogue.
export function EquipmentCatalog({
  onSelect,
}: {
  onSelect: (item: Item) => void;
}) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    listItems()
      .then(setItems)
      .catch((failure: Error) => setError(failure.message));
  }, []);

  if (error) {
    return (
      <div className="alert" role="alert">
        <strong>Could not load catalogue</strong>
        <p>{error}</p>
      </div>
    );
  }
  if (!items) return <p className="loading">Loading…</p>;
  if (items.length === 0) {
    return (
      <section className="card">
        <p className="empty">No equipment to display.</p>
      </section>
    );
  }

  return (
    <section className="card" aria-label="Equipment catalogue">
      <div className="catalog-list">
        {items.map((item) => {
          const outOfService = item.operationalStatus === 'OUT_OF_SERVICE';
          const canRequest = !outOfService && !item.occupied;
          const usageText = outOfService
            ? 'Remains listed, but cannot accept new requests while out of service.'
            : item.occupied
              ? 'Equipment usage: Reserved or on loan'
              : 'Equipment usage: Not reserved';
          return (
            <article className="catalog-item" key={item.id}>
              <div className="item-info">
                <span className="item-title">
                  {item.code} {item.name}
                </span>
                <span className="hint">{usageText}</span>
              </div>
              <div className="item-controls">
                <span className={`badge ${outOfService ? 'oos' : 'neutral'}`}>
                  Operational status:{' '}
                  {outOfService ? 'Out of service' : 'In service'}
                </span>
                <button
                  type="button"
                  className="btn"
                  disabled={!canRequest}
                  onClick={() => onSelect(item)}
                >
                  View equipment and request
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

// S04 Request equipment (screen specification 6.2.2).
export function RequestEquipmentForm({
  item,
  onBack,
  onSubmitted,
}: {
  item: Item;
  onBack: () => void;
  onSubmitted: () => void;
}) {
  const [purpose, setPurpose] = useState('');
  const [pickup, setPickup] = useState('');
  const [returnDue, setReturnDue] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [blockedError, setBlockedError] = useState('');
  const [busy, setBusy] = useState(false);

  const outOfService = item.operationalStatus === 'OUT_OF_SERVICE';

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFieldError('');

    if (!purpose.trim()) {
      setFieldError('Enter a purpose for borrowing this item.');
      return;
    }
    const pickupIso = toIso(pickup);
    if (!pickupIso) {
      setFieldError('Enter a valid proposed pickup date and time.');
      return;
    }
    if (new Date(pickupIso).getTime() <= Date.now()) {
      setFieldError('Proposed pickup must be in the future.');
      return;
    }
    const returnIso = toIso(returnDue);
    if (!returnIso) {
      setFieldError('Enter a valid return deadline.');
      return;
    }
    if (new Date(returnIso).getTime() <= new Date(pickupIso).getTime()) {
      setFieldError('Return deadline must be after pickup.');
      return;
    }

    const summary = [
      `Request ${item.code} ${item.name}?`,
      `Purpose: ${purpose.trim()}`,
      `Proposed pickup: ${show(pickupIso)} (UTC+7)`,
      `Return deadline: ${show(returnIso)} (UTC+7)`,
    ].join('\n');
    if (!window.confirm(summary)) return;

    setBusy(true);
    setBlockedError('');
    try {
      await submitRequest({
        resourceId: item.id,
        purpose: purpose.trim(),
        proposedPickupAt: pickupIso,
        returnDueAt: returnIso,
      });
      onSubmitted();
    } catch (failure) {
      if (
        failure instanceof ApiError &&
        (failure.status === 409 || failure.status === 403)
      ) {
        setBlockedError(failure.message);
      } else {
        setFieldError((failure as Error).message);
      }
      setBusy(false);
    }
  }

  return (
    <div className="columns">
      <form className="card" onSubmit={submit} noValidate>
        <h2>
          {item.code} {item.name}
        </h2>
        <div className="badges">
          <span className={`badge ${outOfService ? 'oos' : ''}`.trim()}>
            {outOfService ? 'Out of service' : 'In service'}
          </span>
          <span className={`badge ${item.occupied ? 'warn' : ''}`}>
            {item.occupied ? 'Reserved or on loan' : 'Not reserved'}
          </span>
        </div>
        <p className="muted">Collection location: {item.location}</p>

        <label className="field">
          Purpose *
          <textarea
            value={purpose}
            onChange={(event) => setPurpose(event.target.value)}
            placeholder="Describe what you need the equipment for"
            required
          />
        </label>

        <label className="field">
          Proposed pickup *
          <input
            type="datetime-local"
            value={pickup}
            onChange={(event) => setPickup(event.target.value)}
            required
          />
        </label>

        <label className="field">
          Return deadline *
          <input
            type="datetime-local"
            value={returnDue}
            min={pickup || undefined}
            onChange={(event) => setReturnDue(event.target.value)}
            required
          />
        </label>

        <p className="hint">
          Pickup must be in the future and before the return deadline.
        </p>

        {fieldError && (
          <div className="alert" role="alert">
            {fieldError}
          </div>
        )}

        <div className="actions equal">
          <button
            className="btn"
            type="submit"
            disabled={busy || Boolean(blockedError)}
          >
            Submit request
          </button>
          <button className="btn outline" type="button" onClick={onBack}>
            Back to catalogue
          </button>
        </div>
      </form>

      {blockedError && (
        <aside className="card" aria-label="Request blocked">
          <h2>Item unavailable</h2>
          <div className="alert" role="alert">
            <strong>Request blocked</strong>
            <p>{blockedError}</p>
          </div>
          <div className="actions">
            <button className="btn outline" type="button" onClick={onBack}>
              Back to catalogue
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}

function statusBadge(status: string): { label: string; tone: string } {
  switch (status) {
    case 'PENDING':
      return { label: 'Pending', tone: 'warn' };
    case 'APPROVED':
      return { label: 'Approved', tone: '' };
    case 'ON_LOAN':
      return { label: 'On loan', tone: 'neutral' };
    case 'RETURNED':
      return { label: 'Returned', tone: '' };
    case 'REJECTED':
      return { label: 'Rejected', tone: 'bad' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'muted' };
    default:
      return { label: status, tone: 'muted' };
  }
}

// Equipment part of S10 My requests.
export function MyEquipmentRequests({ notice }: { notice?: string }) {
  const [requests, setRequests] = useState<EquipmentRequest[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    listRequests()
      .then(setRequests)
      .catch((failure: Error) => setError(failure.message));
  }, []);

  return (
    <div className="stack">
      {notice && (
        <div className="notice success" role="status">
          <strong>Request submitted</strong>
          <p>{notice}</p>
        </div>
      )}

      {error ? (
        <div className="alert" role="alert">
          <strong>Could not load requests</strong>
          <p>{error}</p>
        </div>
      ) : !requests ? (
        <p className="loading">Loading…</p>
      ) : requests.length === 0 ? (
        <section className="card">
          <h2>Requests</h2>
          <p className="empty">You have no equipment requests.</p>
        </section>
      ) : (
        <section className="card">
          <h2>Requests</h2>
          <div className="request-list">
            {requests.map((request) => {
              const badge = statusBadge(request.status);
              const pickupTime = show(
                request.confirmedPickupAt ?? request.proposedPickupAt,
              );
              const returnTime = show(request.returnDueAt);
              return (
                <article className="request-item" key={request.id}>
                  <div className="request-head">
                    <span className="item-title">
                      {shortId(request.id)} · {request.item.code}{' '}
                      {request.item.name}
                    </span>
                    <span className={`badge ${badge.tone}`.trim()}>
                      {badge.label}
                    </span>
                  </div>
                  <p className="request-times">
                    <span>
                      Pickup <strong>{pickupTime}</strong>
                    </span>
                    {request.collectBefore && (
                      <span>
                        Collect before{' '}
                        <strong>{show(request.collectBefore)}</strong>
                      </span>
                    )}
                    <span>
                      Return by <strong>{returnTime}</strong>
                    </span>
                  </p>
                  <p className="hint">{request.purpose}</p>
                  {request.status === 'REJECTED' && request.decisionReason && (
                    <p className="decision-reason">
                      <strong>Decision reason:</strong> {request.decisionReason}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
