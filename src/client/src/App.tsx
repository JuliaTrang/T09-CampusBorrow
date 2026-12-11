import { useEffect, useState } from 'react';
import {
  currentAccount,
  signOut,
  type Account,
  type Role,
} from './features/auth/api';
import { LoginPage } from './features/auth/LoginPage';
import {
  EquipmentCatalog,
  MyEquipmentRequests,
} from './features/equipment/BorrowerEquipment';
import { StaffEquipmentRequests } from './features/equipment/StaffEquipmentRequests';

// The first item is the landing screen of the role (S01-03).
// The server enforces access; this menu only hides what a role cannot use.
const MENU: Record<Role, string[]> = {
  BORROWER: ['Catalog', 'Room schedule', 'My requests'],
  RESOURCE_MANAGER: [
    'Equipment requests',
    'Room requests',
    'Catalog',
    'Room schedule',
    'History',
  ],
  ADMIN: [
    'Equipment requests',
    'Room requests',
    'Catalog',
    'Room schedule',
    'History',
    'Accounts',
  ],
};

function App() {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [screen, setScreen] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    currentAccount()
      .then(setAccount)
      .catch(() => setAccount(null));
  }, []);

  if (account === undefined) return <main>Loading…</main>;
  if (account === null) {
    return (
      <>
        {notice && <p role="status">{notice}</p>}
        <LoginPage
          onSignedIn={(signedIn) => {
            setNotice('');
            setScreen('');
            setAccount(signedIn);
          }}
        />
      </>
    );
  }

  const active = screen || MENU[account.role][0];
  return (
    <>
      <header>
        <strong>CampusBorrow</strong>
        <nav>
          {MENU[account.role].map((item) => (
            <button
              key={item}
              aria-current={item === active ? 'page' : undefined}
              onClick={() => setScreen(item)}
            >
              {item}
            </button>
          ))}
        </nav>
        <span>{account.displayName}</span>
        <button
          onClick={async () => {
            if (!(await signOut())) {
              setNotice('Sign-out could not be confirmed on the server.');
            }
            setAccount(null);
          }}
        >
          Sign out
        </button>
      </header>
      <main>
        <h1>{active}</h1>
        {screenFor(account.role, active, setScreen)}
      </main>
    </>
  );
}

function screenFor(role: Role, screen: string, open: (screen: string) => void) {
  if (role === 'BORROWER' && screen === 'Catalog') {
    return <EquipmentCatalog onSubmitted={() => open('My requests')} />;
  }
  if (role === 'BORROWER' && screen === 'My requests')
    return <MyEquipmentRequests />;
  if (screen === 'Equipment requests') return <StaffEquipmentRequests />;
  return <p>This screen is not built yet.</p>;
}

export default App;
