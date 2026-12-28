import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import type { Role } from '../auth/api';
import {
  createAccount,
  listAccounts,
  resetPassword,
  setAccountStatus,
  type ManagedAccount,
} from './api';

const ROLE_LABEL: Record<Role, string> = {
  BORROWER: 'Borrower',
  RESOURCE_MANAGER: 'Resource Manager',
  ADMIN: 'Admin',
};

const success = (text: string) => (
  <div className="notice success" role="status">
    {text}
  </div>
);

// S13 Accounts, Admin only (UC-03, UC-04, UC-05).
export function Accounts({ ownId }: { ownId: string }) {
  const [accounts, setAccounts] = useState<ManagedAccount[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<ReactNode>(null);

  const load = useCallback(() => {
    listAccounts()
      .then((loaded) => {
        setAccounts(loaded);
        setError('');
      })
      .catch((failure: Error) => setError(failure.message));
  }, []);
  useEffect(load, [load]);

  if (error) {
    return (
      <div className="alert" role="alert">
        <strong>Could not load accounts</strong>
        <p>{error}</p>
      </div>
    );
  }
  if (!accounts) return <p className="loading">Loading…</p>;

  const query = search.trim().toLowerCase();
  const matches = accounts.filter((account) =>
    `${account.username} ${account.email} ${account.displayName}`
      .toLowerCase()
      .includes(query),
  );
  const selected =
    matches.find((account) => account.id === selectedId) ?? matches[0];

  function done(id: string, message: string) {
    setNotice(success(message));
    setCreating(false);
    setSelectedId(id);
    setSearch('');
    load();
  }

  return (
    <div className="workspace">
      {notice}
      <div className="columns staff-columns">
        <section className="card queue-panel" aria-labelledby="accounts-title">
          <header className="panel-head">
            <h2 id="accounts-title">All accounts</h2>
            <button
              type="button"
              className="btn small"
              onClick={() => {
                setCreating(true);
                setNotice(null);
              }}
            >
              New account
            </button>
          </header>
          <div className="catalog-filters">
            <label className="field">
              Search name, username or email
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          </div>
          {matches.length === 0 ? (
            <p className="empty">No account matches your search.</p>
          ) : (
            <ul
              className="scroll-panel queue-list"
              aria-label="Accounts"
              tabIndex={0}
            >
              {matches.map((account) => (
                <li key={account.id}>
                  <button
                    type="button"
                    className="queue-row"
                    aria-pressed={!creating && account.id === selected?.id}
                    onClick={() => {
                      setSelectedId(account.id);
                      setCreating(false);
                      setNotice(null);
                    }}
                  >
                    <span className="queue-main">
                      <StatusBadge status={account.status} />
                      <strong>{account.displayName}</strong>
                      <span className="muted">{account.username}</span>
                    </span>
                    <span className="queue-dates">
                      <span>{ROLE_LABEL[account.role]}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {creating ? (
          <CreateAccount
            onCancel={() => setCreating(false)}
            onCreated={(account) =>
              done(account.id, `Created account ${account.username}.`)
            }
          />
        ) : (
          selected && (
            <AccountPanel
              key={selected.id}
              account={selected}
              own={selected.id === ownId}
              onChanged={(message) => done(selected.id, message)}
            />
          )
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: ManagedAccount['status'] }) {
  const active = status === 'ACTIVE';
  return (
    <span className={`badge ${active ? '' : 'muted'}`.trim()}>
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

function CreateAccount({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (account: ManagedAccount) => void;
}) {
  const [form, setForm] = useState({
    displayName: '',
    username: '',
    email: '',
    password: '',
    role: 'BORROWER' as Role,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onCreated(await createAccount(form));
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <form
      className="card detail-panel"
      aria-label="Create account"
      onSubmit={submit}
    >
      <header className="panel-head">
        <h2>New account</h2>
      </header>
      <div className="panel-body scroll-panel">
        <label className="field">
          Display name
          <input
            value={form.displayName}
            onChange={(event) => set({ displayName: event.target.value })}
            maxLength={100}
            autoComplete="off"
            required
          />
        </label>
        <label className="field">
          Username (3–30 letters, digits or underscores)
          <input
            value={form.username}
            onChange={(event) => set({ username: event.target.value })}
            autoComplete="off"
            required
          />
        </label>
        <label className="field">
          Email
          <input
            type="email"
            value={form.email}
            onChange={(event) => set({ email: event.target.value })}
            autoComplete="off"
            required
          />
        </label>
        <label className="field">
          Role
          <select
            value={form.role}
            onChange={(event) => set({ role: event.target.value as Role })}
          >
            {Object.entries(ROLE_LABEL).map(([role, label]) => (
              <option key={role} value={role}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Initial password (15–64 characters)
          <input
            type="password"
            value={form.password}
            onChange={(event) => set({ password: event.target.value })}
            autoComplete="new-password"
            required
          />
        </label>
      </div>
      <footer className="panel-foot">
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        <div className="actions">
          <button type="submit" className="btn" disabled={busy}>
            Create account
          </button>
          <button type="button" className="btn outline" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </footer>
    </form>
  );
}

function AccountPanel({
  account,
  own,
  onChanged,
}: {
  account: ManagedAccount;
  own: boolean;
  onChanged: (message: string) => void;
}) {
  const [password, setPassword] = useState('');
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = account.status === 'ACTIVE';

  async function run(work: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError('');
    try {
      await work();
      setPassword('');
      setVerified(false);
      onChanged(message);
    } catch (failure) {
      setError((failure as Error).message);
    }
    setBusy(false);
  }

  function toggleStatus() {
    const prompt = active
      ? `Deactivate ${account.username}? All of their sessions end now. Requests and history are kept.`
      : `Reactivate ${account.username}? They must sign in again.`;
    if (!window.confirm(prompt)) return;
    void run(
      () => setAccountStatus(account.id, active ? 'INACTIVE' : 'ACTIVE'),
      `${active ? 'Deactivated' : 'Reactivated'} ${account.username}.`,
    );
  }

  function reset(event: FormEvent) {
    event.preventDefault();
    if (!window.confirm(`Reset the password of ${account.username}?`)) return;
    void run(
      () => resetPassword(account.id, password, verified),
      `Reset the password of ${account.username}. All of their sessions have ended.`,
    );
  }

  return (
    <aside className="card detail-panel" aria-label="Selected account">
      <header className="panel-head">
        <h2>{account.displayName}</h2>
        <StatusBadge status={account.status} />
      </header>
      <div className="panel-body scroll-panel">
        <div className="detail-title">
          <p>
            <strong>Username:</strong> {account.username}
          </p>
          <p>
            <strong>Email:</strong> {account.email}
          </p>
          <p>
            <strong>Role:</strong> {ROLE_LABEL[account.role]}
          </p>
        </div>
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        {own ? (
          <p className="hint">
            This is your account. Another Admin must change its status or
            password.
          </p>
        ) : (
          <>
            <div className="actions">
              <button
                type="button"
                className={`btn ${active ? 'danger' : ''}`.trim()}
                disabled={busy}
                onClick={toggleStatus}
              >
                {active ? 'Deactivate account' : 'Reactivate account'}
              </button>
            </div>
            <form className="panel-form" onSubmit={reset}>
              <h3>Reset password</h3>
              <label className="field">
                New password (15–64 characters)
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={verified}
                  onChange={(event) => setVerified(event.target.checked)}
                />
                I checked this person’s student or staff card, or unit records.
              </label>
              <div className="actions">
                <button
                  type="submit"
                  className="btn outline"
                  disabled={busy || !verified || !password}
                >
                  Reset password
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </aside>
  );
}
