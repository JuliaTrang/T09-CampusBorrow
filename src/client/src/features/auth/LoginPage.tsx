import { useState, type FormEvent } from 'react';
import { signIn, type Account } from './api';

// S01 Sign in (screen specification 6.2.1).
export function LoginPage({
  onSignedIn,
}: {
  onSignedIn: (account: Account) => void;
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
      <h1>CampusBorrow</h1>
      <form onSubmit={submit}>
        <label>
          Username or email
          <input
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            autoComplete="username"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy || !identifier.trim() || !password}>
          Sign in
        </button>
      </form>
    </main>
  );
}
