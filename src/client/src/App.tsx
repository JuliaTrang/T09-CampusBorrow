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
  RequestEquipmentForm,
} from './features/equipment/BorrowerEquipment';
import type { Item } from './features/equipment/api';
import { StaffEquipmentRequests } from './features/equipment/StaffEquipmentRequests';

const STAFF_MENU = [
  'Catalogue',
  'Manage resources',
  'Equipment requests',
  'Handover and returns',
  'Room requests',
  'Room schedule',
  'Request history',
];

// The server enforces access; this menu only hides what a role cannot use (S05-08).
const MENU: Record<Role, string[]> = {
  BORROWER: ['Catalogue', 'Room schedule', 'My requests'],
  RESOURCE_MANAGER: STAFF_MENU,
  ADMIN: [...STAFF_MENU, 'Accounts'],
};

// Landing screen per role (S01-03).
const LANDING: Record<Role, string> = {
  BORROWER: 'Catalogue',
  RESOURCE_MANAGER: 'Equipment requests',
  ADMIN: 'Equipment requests',
};

const ROLE_LABEL: Record<Role, string> = {
  BORROWER: 'Borrower',
  RESOURCE_MANAGER: 'Resource Manager',
  ADMIN: 'Admin',
};

const SUBMITTED_NOTICE =
  'Request submitted as Pending. The item is not reserved until approval.';

function App() {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [screen, setScreen] = useState('');
  const [requestingItem, setRequestingItem] = useState<Item | null>(null);
  const [authNotice, setAuthNotice] = useState('');
  const [requestNotice, setRequestNotice] = useState('');

  useEffect(() => {
    currentAccount()
      .then(setAccount)
      .catch(() => setAccount(null));
  }, []);

  if (account === undefined) {
    return (
      <main className="sign-in">
        <p className="muted">Loading…</p>
      </main>
    );
  }

  if (account === null) {
    return (
      <LoginPage
        notice={authNotice}
        onSignedIn={(signedIn) => {
          setAuthNotice('');
          setRequestNotice('');
          setRequestingItem(null);
          setScreen(LANDING[signedIn.role]);
          setAccount(signedIn);
        }}
      />
    );
  }

  const active = screen || LANDING[account.role];
  const isStaff = account.role !== 'BORROWER';
  const roleLabel = ROLE_LABEL[account.role];
  const heading =
    account.role === 'BORROWER' && active === 'Catalogue'
      ? requestingItem
        ? 'Request equipment'
        : 'Resource catalogue'
      : active;

  function openScreen(next: string) {
    setScreen(next);
    setRequestingItem(null);
    setRequestNotice('');
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="logo" aria-hidden="true">
            CB
          </span>
          <span>CampusBorrow</span>
        </div>
        <span className="eyebrow">{roleLabel}</span>
        <nav aria-label="Main navigation">
          {MENU[account.role].map((item) => (
            <button
              key={item}
              type="button"
              className="nav-item"
              aria-current={item === active ? 'page' : undefined}
              onClick={() => openScreen(item)}
            >
              {item}
            </button>
          ))}
        </nav>
        <div className="account">
          <div className="account-info">
            <strong>{account.displayName}</strong>
            <small>{roleLabel}</small>
          </div>
          <button
            type="button"
            className="btn outline small"
            onClick={async () => {
              if (!(await signOut())) {
                setAuthNotice('Sign-out could not be confirmed on the server.');
              }
              setRequestingItem(null);
              setRequestNotice('');
              setScreen('');
              setAccount(null);
            }}
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="content">
        <header className="page-head">
          <span className={`eyebrow ${isStaff ? 'staff' : ''}`.trim()}>
            {roleLabel}
          </span>
          <h1>{heading}</h1>
          <p className="muted">Times shown in UTC+7</p>
        </header>

        {account.role === 'BORROWER' && active === 'Catalogue' ? (
          requestingItem ? (
            <RequestEquipmentForm
              item={requestingItem}
              onBack={() => setRequestingItem(null)}
              onSubmitted={() => {
                setRequestingItem(null);
                setRequestNotice(SUBMITTED_NOTICE);
                setScreen('My requests');
              }}
            />
          ) : (
            <EquipmentCatalog onSelect={setRequestingItem} />
          )
        ) : account.role === 'BORROWER' && active === 'My requests' ? (
          <MyEquipmentRequests notice={requestNotice} />
        ) : isStaff && active === 'Equipment requests' ? (
          <StaffEquipmentRequests />
        ) : (
          <section className="card">
            <p className="muted">This screen is not built yet.</p>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
