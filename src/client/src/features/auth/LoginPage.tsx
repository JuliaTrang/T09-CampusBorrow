import { useState, type FormEvent } from 'react';
import { signIn, type Account } from './api';

// S01 Sign in (screen specification 6.2.1).
export function LoginPage({
  notice,
  onSignedIn,
  onRegister,
}: {
  notice?: string;
  onSignedIn: (account: Account) => void;
  onRegister: () => void;
}) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSignedIn(await signIn(identifier, password));
    } catch (failure) {
      setPassword('');
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="sign-in">
      <p className="brand">CampusBorrow</p>
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      <form className="card" onSubmit={submit}>
        <h1>Sign in</h1>
        <p className="hint">Sign in with your username or email.</p>
        <label className="field">
          Username or email
          <input
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            placeholder="Enter username or email"
            autoComplete="username"
            required
          />
        </label>
        <label className="field">
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
            autoComplete="current-password"
            required
          />
        </label>
        <button
          className="btn"
          type="submit"
          disabled={busy || !identifier.trim() || !password}
        >
          Sign in
        </button>
        <button type="button" className="link-button" onClick={onRegister}>
          Create Borrower account
        </button>
        {error && (
          <div className="alert" role="alert">
            <strong>Unable to sign in</strong>
            <p>{error}</p>
          </div>
        )}
      </form>
    </main>
  );
}
