import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiError,
  listOverdue,
  listRequests,
  recordHandover,
  recordReturn,
  shortId,
  show,
  type EquipmentRequest,
} from './api';

type View = 'reservations' | 'loans' | 'overdue';

const VIEWS: { id: View; label: string; empty: string }[] = [
  {
    id: 'reservations',
    label: 'Awaiting handover',
    empty: 'No approved reservations are waiting for collection.',
  },
  { id: 'loans', label: 'On loan', empty: 'No items are on loan.' },
  { id: 'overdue', label: 'Overdue', empty: 'No loans are overdue.' },
];

// S06-02: the reason shown when handover is disabled; the server rechecks on confirm.
function handoverBlock(request: EquipmentRequest): string | null {
  if (request.status === 'EXPIRED') return 'Collection window expired.';
  if (request.borrowerActive === false) return 'Borrower inactive.';
  if (request.itemStatus !== 'IN_SERVICE') return 'Item out of service.';
  if (
    request.confirmedPickupAt &&
    Date.now() < new Date(request.confirmedPickupAt).getTime()
  ) {
    return 'Pickup time has not arrived.';
  }
  return null;
}

// Text labels, so the state never depends on colour alone (SF-01 S06).
function LoanState({ request }: { request: EquipmentRequest }) {
  if (request.status === 'EXPIRED')
    return <span className="badge muted">Expired</span>;
  if (request.status === 'APPROVED')
    return <span className="badge">Approved</span>;
  return request.overdue ? (
    <span className="badge bad">Overdue</span>
  ) : (
    <span className="badge neutral">On loan</span>
  );
}

// S06 Handover and returns (UC-13, UC-14, UC-16): approved reservations, open loans
// and current overdue loans, each with its own confirmed action.
export function HandoverAndReturns() {
  const [lists, setLists] = useState<Record<View, EquipmentRequest[]> | null>(
    null,
  );
  const [view, setView] = useState<View>('reservations');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<ReactNode>(null);

  // Only the newest of overlapping reloads may update the lists.
  const latestLoad = useRef(0);
  const load = useCallback(() => {
    const call = ++latestLoad.current;
    Promise.all([listRequests(), listOverdue()])
      .then(([requests, overdue]) => {
        if (call !== latestLoad.current) return;
        setLists({
          reservations: requests.filter(
            (r) => r.status === 'APPROVED' || r.status === 'EXPIRED',
          ),
          loans: requests.filter((r) => r.status === 'ON_LOAN'),
          overdue,
        });
        setError('');
      })
      .catch((failure: Error) => {
        if (call === latestLoad.current) setError(failure.message);
      });
  }, []);

  useEffect(load, [load]);

  // A failed read is reported, never shown as an empty list (UC-16 E3).
  if (error) {
    return (
      <div className="alert" role="alert">
        <strong>Could not load handover and returns</strong>
        <p>{error}</p>
      </div>
    );
  }
  if (!lists) return <p className="loading">Loading…</p>;

  const rows = lists[view];
  const current = VIEWS.find((v) => v.id === view)!;
  const selected = rows.find((r) => r.id === selectedId) ?? rows[0];

  function onResult(result: ReactNode) {
    setNotice(result);
    setSelectedId(null);
    load();
  }

  return (
    <div className="workspace">
      {notice}
      <div className="tabs" role="tablist" aria-label="Handover views">
        {VIEWS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            className="tab"
            aria-selected={id === view}
            onClick={() => {
              setView(id);
              setSelectedId(null);
              setNotice(null);
            }}
          >
            {label} <span className="muted">{lists[id].length}</span>
          </button>
        ))}
      </div>
      <div className="columns staff-columns">
        <section className="card queue-panel" aria-labelledby="loan-list-title">
          <header className="panel-head">
            <h2 id="loan-list-title">{current.label}</h2>
            <span className="muted">{rows.length} requests</span>
          </header>
          {rows.length === 0 ? (
            <p className="empty">{current.empty}</p>
          ) : (
            <ul
              className="scroll-panel queue-list"
              aria-label={current.label}
              tabIndex={0}
            >
              {rows.map((request) => (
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
                      <LoanState request={request} />
                      <strong>
                        {request.item.code} · {request.item.name}
                      </strong>
                      <span className="muted">
                        {request.borrower} · {shortId(request.id)}
                      </span>
                    </span>
                    <span className="queue-dates">
                      {request.status === 'ON_LOAN' ? (
                        <span>
                          <span className="muted">Handed over</span>{' '}
                          {show(request.handedOverAt ?? null)}
                        </span>
                      ) : (
                        <span>
                          <span className="muted">Collect before</span>{' '}
                          {show(request.collectBefore)}
                        </span>
                      )}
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

        {selected && (
          <LoanPanel
            key={`${selected.id}-${selected.version}`}
            request={selected}
            onResult={onResult}
          />
        )}
      </div>
    </div>
  );
}

function LoanPanel({
  request,
  onResult,
}: {
  request: EquipmentRequest;
  onResult: (result: ReactNode) => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const onLoan = request.status === 'ON_LOAN';
  const blocked = onLoan ? null : handoverBlock(request);
  const label = `${request.item.code} ${request.item.name}`;

  async function act() {
    setError('');
    const prompt = onLoan
      ? `Confirm that ${label} (${shortId(request.id)}) has been physically received back from ${request.borrower}?`
      : `Confirm that ${request.borrower} has collected ${label} (${shortId(request.id)})? Check the person and the item first.`;
    if (!window.confirm(prompt)) return;

    setBusy(true);
    try {
      const done = onLoan
        ? await recordReturn(request.id)
        : await recordHandover(request.id);
      onResult(
        <div className="notice success" role="status">
          {onLoan ? (
            <>
              <strong>Returned · {label}</strong>
              <p>
                Return recorded at {show(done.returnedAt ?? null)}. The item
                keeps its catalogue visibility and operational status.
              </p>
            </>
          ) : (
            <>
              <strong>On loan · {label}</strong>
              <p>
                Handover recorded at {show(done.handedOverAt ?? null)}. Return
                deadline: {show(done.returnDueAt)}.
              </p>
            </>
          )}
        </div>,
      );
    } catch (failure) {
      // 409: handed over, returned, cancelled or expired meanwhile; show the current state.
      if (failure instanceof ApiError && failure.status === 409) {
        // A refusal such as "pickup not reached" leaves the row unchanged, so the
        // reload keeps this panel mounted; keep it usable for a retry.
        setBusy(false);
        onResult(
          <div className="alert" role="alert">
            <strong>
              {onLoan ? 'Return not recorded' : 'Not handed over'}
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
      aria-label={onLoan ? 'Record return' : 'Record handover'}
    >
      <header className="panel-head">
        <h2>{onLoan ? 'Record return' : 'Record handover'}</h2>
        <LoanState request={request} />
      </header>
      <div className="panel-body scroll-panel">
        <div className="detail-title">
          <h3>
            {request.item.name}{' '}
            <span className="muted">{request.item.code}</span>
          </h3>
          <p>
            <strong>Borrower:</strong> {request.borrower}
            {request.borrowerActive === false && ' (inactive)'}{' '}
            <span className="muted">· {shortId(request.id)}</span>
          </p>
          <p>
            <strong>Purpose:</strong> {request.purpose}
          </p>
        </div>
        <dl className="dates">
          {onLoan ? (
            <div>
              <dt>Handed over</dt>
              <dd>{show(request.handedOverAt ?? null)}</dd>
            </div>
          ) : (
            <>
              <div>
                <dt>Confirmed pickup</dt>
                <dd>{show(request.confirmedPickupAt)}</dd>
              </div>
              <div className="collect">
                <dt>Collect before</dt>
                <dd>{show(request.collectBefore)}</dd>
              </div>
            </>
          )}
          <div>
            <dt>Return deadline</dt>
            <dd>{show(request.returnDueAt)}</dd>
          </div>
        </dl>
        {onLoan && request.overdue && (
          <p className="decision-reason">
            <strong>Overdue.</strong> The return deadline has passed. The item
            stays on loan until its return is recorded.
          </p>
        )}
      </div>

      <footer className="panel-foot">
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        {blocked ? (
          <p className="hint" role="note">
            Handover unavailable: {blocked}
          </p>
        ) : (
          <p className="hint">
            {onLoan
              ? 'Record the return only after receiving the item.'
              : 'Hand over only to the Borrower, after checking the item. Pickup is allowed from the confirmed time until Collect before.'}
          </p>
        )}
        <div className="actions">
          <button
            type="button"
            className="btn"
            disabled={busy || Boolean(blocked)}
            onClick={act}
          >
            {onLoan ? 'Record return' : 'Record handover'}
          </button>
        </div>
      </footer>
    </aside>
  );
}
