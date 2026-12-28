import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { ApiError } from '../equipment/api';
import {
  createResource,
  listResources,
  setServiceStatus,
  setVisibility,
  updateResource,
  type Resource,
  type ResourceFields,
  type ResourceFilters,
  type ResourcePage,
} from './api';

const NO_FILTERS: ResourceFilters = {
  search: '',
  type: '',
  visibility: '',
  status: '',
};

const USAGE = { RESERVED: 'Reserved', ON_LOAN: 'On loan' };

// S14 Manage resources (UC-08, UC-09). With readOnly it is the staff view of
// the S03 catalogue: the same search and details, Hidden included.
export function ManageResources({ readOnly = false }: { readOnly?: boolean }) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ResourcePage | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<ReactNode>(null);

  // Typing starts overlapping loads; only the newest one may update the list.
  const latestLoad = useRef(0);
  const load = useCallback(() => {
    const call = ++latestLoad.current;
    listResources(filters, page)
      .then((loaded) => {
        if (call !== latestLoad.current) return;
        setData(loaded);
        setError('');
      })
      .catch((failure: Error) => {
        if (call === latestLoad.current) setError(failure.message);
      });
  }, [filters, page]);
  useEffect(load, [load]);

  function filter(change: Partial<ResourceFilters>) {
    setFilters({ ...filters, ...change });
    setPage(1);
  }

  if (error) {
    return (
      <div className="alert" role="alert">
        <strong>Could not load resources</strong>
        <p>{error}</p>
        <button type="button" className="btn outline small" onClick={load}>
          Retry
        </button>
      </div>
    );
  }
  if (!data) return <p className="loading">Loading…</p>;

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const selected =
    data.items.find((item) => item.id === selectedId) ?? data.items[0];

  return (
    <div className="workspace">
      {notice}
      <div className="columns staff-columns">
        <section className="card queue-panel" aria-labelledby="resources-title">
          <header className="panel-head">
            <h2 id="resources-title">Resources</h2>
            <span className="muted" role="status">
              {data.total} resources · page {data.page} of {pages}
            </span>
            {!readOnly && (
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  setCreating(true);
                  setNotice(null);
                }}
              >
                New resource
              </button>
            )}
          </header>
          <div className="catalog-filters resource-filters">
            <label className="field">
              Search code or name
              <input
                type="search"
                value={filters.search}
                onChange={(event) => filter({ search: event.target.value })}
              />
            </label>
            <label className="field">
              Type
              <select
                value={filters.type}
                onChange={(event) => filter({ type: event.target.value })}
              >
                <option value="">All types</option>
                <option value="EQUIPMENT">Equipment</option>
                <option value="ROOM">Room</option>
              </select>
            </label>
            <label className="field">
              Visibility
              <select
                value={filters.visibility}
                onChange={(event) => filter({ visibility: event.target.value })}
              >
                <option value="">Any visibility</option>
                <option value="VISIBLE">Visible</option>
                <option value="HIDDEN">Hidden</option>
              </select>
            </label>
            <label className="field">
              Operational status
              <select
                value={filters.status}
                onChange={(event) => filter({ status: event.target.value })}
              >
                <option value="">All statuses</option>
                <option value="IN_SERVICE">In service</option>
                <option value="OUT_OF_SERVICE">Out of service</option>
              </select>
            </label>
          </div>
          {data.items.length === 0 ? (
            <p className="empty">No resource matches your filters.</p>
          ) : (
            <ul
              className="scroll-panel queue-list"
              aria-label="Resource list"
              tabIndex={0}
            >
              {data.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="queue-row"
                    aria-pressed={!creating && item.id === selected?.id}
                    onClick={() => {
                      setSelectedId(item.id);
                      setCreating(false);
                      setNotice(null);
                    }}
                  >
                    <span className="queue-main">
                      <strong>
                        {item.code} · {item.name}
                      </strong>
                      <span className="muted">{item.location}</span>
                    </span>
                    <span className="queue-dates">
                      <span>
                        {item.visibility === 'VISIBLE' ? 'Visible' : 'Hidden'}
                      </span>
                      <ServiceBadge status={item.operationalStatus} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {pages > 1 && (
            <footer className="panel-foot">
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

        {creating ? (
          <CreateResource
            onCancel={() => setCreating(false)}
            onCreated={(resource) => {
              setCreating(false);
              setSelectedId(resource.id);
              // The list is paged, so search for the new code to show it.
              setFilters({ ...NO_FILTERS, search: resource.code });
              setPage(1);
              setNotice(
                <div className="notice success" role="status">
                  Created {resource.code} as Hidden and Out of service. Confirm
                  it is ready, then set it In service and Visible.
                </div>,
              );
            }}
          />
        ) : (
          selected && (
            <ResourcePanel
              key={`${selected.id}-${selected.version}`}
              resource={selected}
              readOnly={readOnly}
              onResult={(result) => {
                // Keep it selected when a filter or the order changes.
                setSelectedId(selected.id);
                setNotice(result);
                load();
              }}
            />
          )
        )}
      </div>
    </div>
  );
}

function ServiceBadge({ status }: { status: Resource['operationalStatus'] }) {
  const inService = status === 'IN_SERVICE';
  return (
    <span className={`badge ${inService ? 'neutral' : 'oos'}`}>
      {inService ? 'In service' : 'Out of service'}
    </span>
  );
}

interface FieldValues {
  name: string;
  location: string;
  description: string;
  capacity: string;
}

const toFields = (
  values: FieldValues,
  type: Resource['type'],
): ResourceFields => ({
  name: values.name,
  location: values.location,
  description: values.description,
  capacity: type === 'ROOM' ? Number(values.capacity) : null,
});

function Fields({
  values,
  type,
  onChange,
}: {
  values: FieldValues;
  type: Resource['type'];
  onChange: (values: FieldValues) => void;
}) {
  return (
    <>
      <label className="field">
        Name
        <input
          value={values.name}
          onChange={(event) =>
            onChange({ ...values, name: event.target.value })
          }
          maxLength={100}
          required
        />
      </label>
      <label className="field">
        Location
        <input
          value={values.location}
          onChange={(event) =>
            onChange({ ...values, location: event.target.value })
          }
          maxLength={200}
          required
        />
      </label>
      {type === 'ROOM' && (
        <label className="field">
          Capacity
          <input
            type="number"
            min={1}
            step={1}
            value={values.capacity}
            onChange={(event) =>
              onChange({ ...values, capacity: event.target.value })
            }
            required
          />
        </label>
      )}
      <label className="field">
        Description (optional)
        <textarea
          value={values.description}
          onChange={(event) =>
            onChange({ ...values, description: event.target.value })
          }
          maxLength={2000}
        />
      </label>
    </>
  );
}

function CreateResource({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (resource: Resource) => void;
}) {
  const [code, setCode] = useState('');
  const [type, setType] = useState<Resource['type']>('EQUIPMENT');
  const [values, setValues] = useState<FieldValues>({
    name: '',
    location: '',
    description: '',
    capacity: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onCreated(
        await createResource({ code, type, ...toFields(values, type) }),
      );
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <form
      className="card detail-panel"
      aria-label="Create resource"
      onSubmit={submit}
    >
      <header className="panel-head">
        <h2>New resource</h2>
      </header>
      <div className="panel-body scroll-panel">
        <label className="field">
          Type
          <select
            value={type}
            onChange={(event) =>
              setType(event.target.value as Resource['type'])
            }
          >
            <option value="EQUIPMENT">Equipment</option>
            <option value="ROOM">Room</option>
          </select>
        </label>
        <label className="field">
          Code (3–30 letters, digits, hyphens or underscores)
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            required
          />
        </label>
        <Fields values={values} type={type} onChange={setValues} />
        <p className="hint">Code and type cannot change after creation.</p>
      </div>
      <footer className="panel-foot">
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        <div className="actions">
          <button type="submit" className="btn" disabled={busy}>
            Create resource
          </button>
          <button type="button" className="btn outline" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </footer>
    </form>
  );
}

function ResourcePanel({
  resource,
  readOnly,
  onResult,
}: {
  resource: Resource;
  readOnly: boolean;
  onResult: (result: ReactNode) => void;
}) {
  const [values, setValues] = useState<FieldValues>({
    name: resource.name,
    location: resource.location,
    description: resource.description,
    capacity: String(resource.capacity ?? ''),
  });
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const visible = resource.visibility === 'VISIBLE';
  const inService = resource.operationalStatus === 'IN_SERVICE';

  async function run(work: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError('');
    try {
      await work();
      onResult(
        <div className="notice success" role="status">
          {message}
        </div>,
      );
    } catch (failure) {
      const text = (failure as Error).message;
      // 409: show the current record; a newer version remounts this panel (BR-17).
      if (failure instanceof ApiError && failure.status === 409) {
        onResult(
          <div className="alert" role="alert">
            <strong>Not saved</strong>
            <p>{text}</p>
          </div>,
        );
      } else {
        setError(text);
      }
    }
    setBusy(false);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    void run(
      () => updateResource(resource, toFields(values, resource.type)),
      `Saved ${resource.code}.`,
    );
  }

  function changeStatus() {
    if (inService && !reason.trim()) {
      setError('Enter a reason of 1–500 characters.');
      return;
    }
    void run(
      () =>
        setServiceStatus(
          resource,
          inService ? 'OUT_OF_SERVICE' : 'IN_SERVICE',
          reason,
        ),
      `${resource.code} is now ${inService ? 'Out of service' : 'In service'}.`,
    );
  }

  return (
    <aside className="card detail-panel" aria-label="Selected resource">
      <header className="panel-head">
        <h2>{resource.name}</h2>
        <span className="resource-code">{resource.code}</span>
      </header>
      <div className="panel-body scroll-panel">
        <dl className="item-state">
          <div>
            <dt>Visibility</dt>
            <dd>
              <span className={`badge ${visible ? 'neutral' : 'muted'}`}>
                {visible ? 'Visible' : 'Hidden'}
              </span>
            </dd>
          </div>
          <div>
            <dt>Operational status</dt>
            <dd>
              <ServiceBadge status={resource.operationalStatus} />
            </dd>
          </div>
          {resource.type === 'EQUIPMENT' && (
            <div>
              <dt>Usage</dt>
              <dd>
                <span
                  className={`badge ${resource.usage ? 'warn' : 'neutral'}`}
                >
                  {resource.usage ? USAGE[resource.usage] : 'Not reserved'}
                </span>
              </dd>
            </div>
          )}
        </dl>
        {resource.outOfServiceReason && (
          <p>
            <strong>Out of service reason (staff only):</strong>{' '}
            {resource.outOfServiceReason}
          </p>
        )}
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        {readOnly ? (
          <div className="detail-title">
            <p>
              <strong>Location:</strong> {resource.location}
            </p>
            {resource.type === 'ROOM' && (
              <p>
                <strong>Capacity:</strong> {resource.capacity}
              </p>
            )}
            {resource.description && <p>{resource.description}</p>}
          </div>
        ) : (
          <>
            <form className="panel-form" onSubmit={save}>
              <h3>Details</h3>
              <Fields
                values={values}
                type={resource.type}
                onChange={setValues}
              />
              <div className="actions">
                <button type="submit" className="btn" disabled={busy}>
                  Save details
                </button>
              </div>
            </form>
            <section
              className="panel-form"
              aria-label="Publication and service"
            >
              <h3>Publication and service</h3>
              <label className="field">
                Reason or note
                <textarea
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  maxLength={500}
                />
                <span className="hint">
                  Required to set Out of service, optional otherwise. Borrowers
                  never see it.
                </span>
              </label>
              <div className="actions">
                <button
                  type="button"
                  className={`btn ${inService ? 'danger' : ''}`.trim()}
                  disabled={busy}
                  onClick={changeStatus}
                >
                  {inService ? 'Set out of service' : 'Set in service'}
                </button>
                <button
                  type="button"
                  className="btn outline"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () =>
                        setVisibility(
                          resource,
                          visible ? 'HIDDEN' : 'VISIBLE',
                          reason,
                        ),
                      `${resource.code} is now ${visible ? 'Hidden' : 'Visible'}.`,
                    )
                  }
                >
                  {visible ? 'Hide from Borrowers' : 'Make visible'}
                </button>
              </div>
              <p className="hint">
                Existing requests, bookings and loans are kept.
              </p>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
