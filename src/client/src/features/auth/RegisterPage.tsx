import { useState, type FormEvent } from 'react';
import { register } from './api';

// S11 Create Borrower account (UC-06). There is no role choice (BR-11).
export function RegisterPage({
  onRegistered,
  onBack,
}: {
  onRegistered: (username: string) => void;
  onBack: () => void;
}) {
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password !== confirmation) {
      setError('Password confirmation does not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const account = await register({
        displayName,
        username,
        email,
        password,
        passwordConfirmation: confirmation,
      });
      onRegistered(account.username);
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="sign-in">
      <p className="brand">CampusBorrow</p>
      <form className="card" onSubmit={submit}>
        <h1>Create account</h1>
        <p className="hint">Register as a Borrower.</p>
        <label className="field">
          Display name
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            autoComplete="name"
            maxLength={100}
            required
          />
        </label>
        <label className="field">
          Username
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            aria-describedby="username-hint"
            required
          />
          <span className="hint" id="username-hint">
            3–30 letters, digits or underscores.
          </span>
        </label>
        <label className="field">
          Email
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
          />
        </label>
        <label className="field">
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            aria-describedby="password-hint"
            required
          />
          <span className="hint" id="password-hint">
            15–64 characters. Spaces are allowed.
          </span>
        </label>
        <label className="field">
          Confirm password
          <input
            type="password"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            autoComplete="new-password"
            required
          />
        </label>
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        <button className="btn" type="submit" disabled={busy}>
          Create account
        </button>
        <button type="button" className="link-button" onClick={onBack}>
          Back to sign in
        </button>
      </form>
    </main>
  );
}
