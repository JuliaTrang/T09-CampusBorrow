import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  ApiError,
  cancelRequest,
  listItems,
  listRequests,
  shortId,
  show,
  submitRequest,
  toIso,
  usageLabel,
  type EquipmentRequest,
  type Item,
} from './api';

const PAGE_SIZE = 20; // BR-14

// Equipment part of S03 Catalogue.
export function EquipmentCatalog({
  onSelect,
}: {
  onSelect: (item: Item) => void;
}) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [operationalStatus, setOperationalStatus] = useState('');
  const [page, setPage] = useState(1);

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

  const query = search.trim().toLowerCase();
  const matches = items.filter(
    (item) =>
      (!operationalStatus || item.operationalStatus === operationalStatus) &&
      `${item.code} ${item.name}`.toLowerCase().includes(query),
  );

  const pages = Math.ceil(matches.length / PAGE_SIZE);
  const shown = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <section className="card catalogue" aria-label="Equipment catalogue">
      <header className="panel-head">
        <h2>Equipment</h2>
        <span className="muted" role="status">
          {matches.length} of {items.length} items
        </span>
      </header>
      <div className="catalog-filters">
        <label className="field">
          Search code or name
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <div className="field">
          <label htmlFor="catalog-operational-status">Operational status</label>
          <select
            id="catalog-operational-status"
            value={operationalStatus}
            onChange={(event) => {
              setOperationalStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="IN_SERVICE">In-service equipment</option>
            <option value="OUT_OF_SERVICE">Out-of-service equipment</option>
          </select>
        </div>
      </div>
      {matches.length === 0 ? (
        <p className="empty">No equipment matches your filters.</p>
      ) : (
        <div
          className="scroll-panel"
          role="region"
          aria-label="Equipment list"
          tabIndex={0}
        >
          <table className="catalog-table" role="table">
            <thead>
              <tr>
                <th scope="col">Equipment</th>
                <th scope="col">Collection location</th>
                <th scope="col">Operational status</th>
                <th scope="col">Equipment usage</th>
                <th scope="col">Request</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((item) => {
                const outOfService =
                  item.operationalStatus === 'OUT_OF_SERVICE';
                return (
                  <tr key={item.id} role="row">
                    <td role="cell">
                      <span className="resource-code">{item.code}</span>
                      <strong>{item.name}</strong>
                    </td>
                    <td role="cell">{item.location}</td>
                    <td role="cell">
                      <span
                        className={`badge ${outOfService ? 'oos' : 'neutral'}`}
                      >
                        {outOfService ? 'Out of service' : 'In service'}
                      </span>
                    </td>
                    <td role="cell">
                      {outOfService ? (
                        <span className="hint">
                          Remains listed, but cannot accept new requests.
                        </span>
                      ) : (
                        <span
                          className={`badge ${item.occupied ? 'warn' : 'neutral'}`}
                        >
                          {usageLabel(item)}
                        </span>
                      )}
                    </td>
                    <td role="cell">
                      <button
                        type="button"
                        className="btn"
                        disabled={outOfService || item.occupied}
                        onClick={() => onSelect(item)}
                      >
                        View equipment and request
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <footer className="panel-foot">
          <p className="hint">
            Page {page} of {pages}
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
      )}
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
    <div className="columns form-columns">
      <form className="card form-panel" onSubmit={submit} noValidate>
        <h2>Request details</h2>

        <label className="field">
          Purpose *
          <textarea
            value={purpose}
            onChange={(event) => setPurpose(event.target.value)}
            placeholder="Describe what you need the equipment for"
            required
          />
        </label>

        <div className="input-pair">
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
        </div>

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

      <aside
        className="card form-panel item-summary"
        aria-label="Selected equipment"
      >
        <h2>Selected equipment</h2>
        <div className="detail-title">
          <h3>
            {item.name} <span className="muted">{item.code}</span>
          </h3>
        </div>
        <dl className="item-state">
          <div>
            <dt>Operational status</dt>
            <dd>
              <span className={`badge ${outOfService ? 'oos' : 'neutral'}`}>
                {outOfService ? 'Out of service' : 'In service'}
              </span>
            </dd>
          </div>
          <div>
            <dt>Equipment usage</dt>
            <dd>
              <span className={`badge ${item.occupied ? 'warn' : 'neutral'}`}>
                {usageLabel(item)}
              </span>
            </dd>
          </div>
          <div>
            <dt>Collection location</dt>
            <dd>{item.location}</dd>
          </div>
        </dl>

        {blockedError && (
          <div className="alert" role="alert">
            <strong>Item unavailable · Request blocked</strong>
            <p>{blockedError}</p>
          </div>
        )}
      </aside>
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
    case 'EXPIRED':
      return { label: 'Expired', tone: 'muted' };
    default:
      return { label: status, tone: 'muted' };
  }
}

// The list reports an uncollected reservation past Collect before as EXPIRED,
// so APPROVED here is always uncollected and still cancellable (UC-15).
const cancellable = (request: EquipmentRequest) =>
  request.status === 'PENDING' || request.status === 'APPROVED';

// Equipment part of S10 My requests; each request opens S10a (UC-21).
export function MyEquipmentRequests({
  notice,
  onOpenHistory,
}: {
  notice?: string;
  onOpenHistory?: (id: string) => void;
}) {
  const [requests, setRequests] = useState<EquipmentRequest[] | null>(null);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState<EquipmentRequest | null>(null);
  const [message, setMessage] = useState<{
    tone: 'success' | 'error';
    title: string;
    text: string;
  } | null>(null);

  const load = useCallback(() => {
    listRequests()
      .then((loaded) => {
        setRequests(loaded);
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
        <div
          className={`columns ${cancelling ? 'cancel-columns' : 'single-column'}`}
        >
          <section
            className="card requests-panel"
            aria-labelledby="my-requests-title"
          >
            <header className="panel-head">
              <h2 id="my-requests-title">Requests</h2>
              <span className="muted">{requests.length} requests</span>
            </header>
            <div
              className="scroll-panel request-list"
              role="region"
              aria-label="Request list"
              tabIndex={0}
            >
              {requests.map((request) => {
                // Overdue is derived by the server and shown only on own requests (FR-04-06).
                const badge = request.overdue
                  ? { label: 'On loan · Overdue', tone: 'bad' }
                  : statusBadge(request.status);
                const pickupTime = show(
                  request.confirmedPickupAt ?? request.proposedPickupAt,
                );
                const returnTime = show(request.returnDueAt);
                const selected = cancelling?.id === request.id;
                return (
                  <article
                    className={`request-item ${selected ? 'selected' : ''}`.trim()}
                    key={request.id}
                  >
                    <div className="request-head">
                      <span className={`badge ${badge.tone}`.trim()}>
                        {badge.label}
                      </span>
                      <h3>
                        {request.item.name}{' '}
                        <span className="muted">{request.item.code}</span>
                      </h3>
                      <span className="resource-code">
                        {shortId(request.id)}
                      </span>
                      {onOpenHistory && (
                        <button
                          type="button"
                          className="btn outline"
                          aria-label={`View history of ${request.item.name} ${shortId(request.id)}`}
                          onClick={() => onOpenHistory(request.id)}
                        >
                          View history
                        </button>
                      )}
                      {cancellable(request) && (
                        <button
                          type="button"
                          className="btn danger"
                          aria-expanded={selected}
                          aria-controls={
                            selected ? 'cancel-request-panel' : undefined
                          }
                          onClick={() => {
                            setCancelling(request);
                            setMessage(null);
                          }}
                        >
                          Cancel request
                        </button>
                      )}
                    </div>
                    <dl className="dates">
                      <div>
                        <dt>Pickup</dt>
                        <dd>{pickupTime}</dd>
                      </div>
                      {request.collectBefore && (
                        <div className="collect">
                          <dt>Collect before</dt>
                          <dd>{show(request.collectBefore)}</dd>
                        </div>
                      )}
                      <div>
                        <dt>Return deadline</dt>
                        <dd>{returnTime}</dd>
                      </div>
                    </dl>
                    <p className="hint">{request.purpose}</p>
                    {request.status === 'APPROVED' && (
                      <p className="hint">
                        Cancellation eligible before handover and requires a
                        reason; after handover return instead.
                      </p>
                    )}
                    {request.status === 'ON_LOAN' &&
                      (request.overdue ? (
                        <p className="decision-reason">
                          <strong>Overdue.</strong> The return deadline has
                          passed. Return the item to staff as soon as possible.
                        </p>
                      ) : (
                        <p className="hint">
                          Handed over {show(request.handedOverAt ?? null)}.
                          Return it to staff by the deadline.
                        </p>
                      ))}
                    {request.status === 'RETURNED' && (
                      <p className="hint">
                        Returned {show(request.returnedAt ?? null)}.
                      </p>
                    )}
                    {request.status === 'EXPIRED' && (
                      <p className="decision-reason expired">
                        <strong>Collection window expired.</strong> The item was
                        not collected before {show(request.collectBefore)}, so
                        the reservation is released. Handover is unavailable.
                      </p>
                    )}
                    {request.status === 'REJECTED' &&
                      request.decisionReason && (
                        <p className="decision-reason">
                          <strong>Decision reason:</strong>{' '}
                          {request.decisionReason}
                        </p>
                      )}
                    {request.status === 'CANCELLED' &&
                      request.cancellationReason && (
                        <p className="decision-reason">
                          <strong>Cancellation reason:</strong>{' '}
                          {request.cancellationReason}
                        </p>
                      )}
                  </article>
                );
              })}
            </div>
          </section>

          {cancelling && (
            <CancelPanel
              key={cancelling.id}
              request={cancelling}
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

// S10 alternative state: confirm cancellation (UC-15, C2 op 7).
function CancelPanel({
  request,
  onBack,
  onDone,
}: {
  request: EquipmentRequest;
  onBack: () => void;
  onDone: (result: {
    tone: 'success' | 'error';
    title: string;
    text: string;
  }) => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const label = `${shortId(request.id)} ${request.item.code} ${request.item.name}`;
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed || trimmed.length > 500) {
      setError('Enter a cancellation reason of 1–500 characters.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await cancelRequest(request.id, trimmed);
      onDone({
        tone: 'success',
        title: 'Request cancelled',
        text:
          request.status === 'APPROVED'
            ? `${label} is Cancelled and the reservation is released.`
            : `${label} is Cancelled.`,
      });
    } catch (failure) {
      // 409: the request changed (handed over, expired, decided); show the reloaded list.
      if (failure instanceof ApiError && failure.status === 409) {
        onDone({
          tone: 'error',
          title: 'Request not cancelled',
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
      id="cancel-request-panel"
      className="card form-panel"
      aria-label="Confirm cancellation"
      onSubmit={confirm}
      noValidate
    >
      <h2 tabIndex={-1} ref={heading}>
        Confirm cancellation
      </h2>
      <p className="muted">{label}</p>
      <label className="field">
        Current status
        <input value={statusBadge(request.status).label} readOnly />
      </label>
      <div className="notice warn">
        <strong>Cancellation window</strong>
        <p>
          Cancellation is only eligible before handover. After handover, return
          the item instead.
        </p>
      </div>
      <label className="field">
        <span>
          Cancellation reason <span className="tag">Required</span>
        </span>
        <textarea
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setError('');
          }}
          placeholder="Add a reason"
          maxLength={500}
          required
        />
        <span className="hint">Enter 1–500 characters after trimming.</span>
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
