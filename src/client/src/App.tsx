import { useEffect, useRef, useState } from 'react';
import {
  currentAccount,
  signOut,
  type Account,
  type Role,
} from './features/auth/api';
import { Accounts } from './features/accounts/Accounts';
import { LoginPage } from './features/auth/LoginPage';
import { RegisterPage } from './features/auth/RegisterPage';
import {
  EquipmentCatalog,
  MyEquipmentRequests,
  RequestEquipmentForm,
} from './features/equipment/BorrowerEquipment';
import type { Item } from './features/equipment/api';
import { HandoverAndReturns } from './features/equipment/HandoverAndReturns';
import { StaffEquipmentRequests } from './features/equipment/StaffEquipmentRequests';
import { RequestDetails } from './features/history/RequestDetails';
import { RequestHistory } from './features/history/RequestHistory';
import { ManageResources } from './features/resources/ManageResources';
import type { Schedule } from './features/rooms/api';
import { MyRoomBookings } from './features/rooms/MyRoomBookings';
import { RequestRoomForm, RoomSchedule } from './features/rooms/RoomSchedule';
import { StaffRoomRequests } from './features/rooms/StaffRoomRequests';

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

// Stroke paths (24×24, Lucide style) for the sidebar links; decorative only.
const NAV_ICON: Record<string, string> = {
  Catalogue: 'M4 5h16v14H4zM4 10h16M9 10v9',
  'Manage resources': 'M4 7h16M4 12h16M4 17h10M18 15v4M16 17h4',
  'Equipment requests': 'M9 4h6v3H9zM6 6h3M15 6h3v14H6V6M9 12h6M9 16h4',
  'Handover and returns': 'M4 8h13l-3-3M20 16H7l3 3',
  'Room requests': 'M4 20V6l8-3 8 3v14M9 20v-5h6v5',
  'Room schedule': 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  'Request history': 'M4 12a8 8 0 1 0 2.3-5.6L4 9M4 4v5h5M12 8v4l3 2',
  'My requests': 'M6 4h12v16H6zM9 9h6M9 13h6M9 17h3',
  Accounts:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M21 20c0-2.6-1.6-4.8-4-5.6',
};

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (
    words
      .slice(0, 2)
      .map((word) => word[0].toUpperCase())
      .join('') || '?'
  );
}

const SUBMITTED_NOTICE =
  'Request submitted as Pending. The item is not reserved until approval.';
const BOOKING_NOTICE =
  'Room request submitted as Pending. The room is not reserved until approval.';

function App() {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [screen, setScreen] = useState('');
  const [requestingItem, setRequestingItem] = useState<Item | null>(null);
  const [authNotice, setAuthNotice] = useState('');
  const [registering, setRegistering] = useState(false);
  const [requestNotice, setRequestNotice] = useState('');
  // The Borrower's request opened in S10a, from My requests.
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [requestingRoom, setRequestingRoom] = useState<Schedule | null>(null);
  const [scheduleSelection, setScheduleSelection] = useState<{
    roomId: string;
    date: string;
  }>();
  const [myTab, setMyTab] = useState<'Equipment' | 'Rooms'>('Equipment');

  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    currentAccount()
      .then(setAccount)
      .catch(() => setAccount(null));
  }, []);

  // On narrow screens the nav is a horizontal row; keep the active link visible.
  useEffect(() => {
    const link = navRef.current?.querySelector('[aria-current="page"]');
    if (typeof link?.scrollIntoView === 'function') {
      link.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
  }, [screen, account]);

  if (account === undefined) {
    return (
      <main className="sign-in">
        <p className="loading">Loading…</p>
      </main>
    );
  }

  if (account === null && registering) {
    return (
      <RegisterPage
        onBack={() => setRegistering(false)}
        onRegistered={(username) => {
          setAuthNotice(`Account ${username} created. Sign in to continue.`);
          setRegistering(false);
        }}
      />
    );
  }

  if (account === null) {
    return (
      <LoginPage
        notice={authNotice}
        onRegister={() => {
          setAuthNotice('');
          setRegistering(true);
        }}
        onSignedIn={(signedIn) => {
          setAuthNotice('');
          setRequestNotice('');
          setRequestingItem(null);
          setRequestingRoom(null);
          setScheduleSelection(undefined);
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
      : account.role === 'BORROWER' && active === 'My requests' && historyId
        ? 'Request details and history'
        : account.role === 'BORROWER' &&
            active === 'Room schedule' &&
            requestingRoom
          ? 'Request a room'
          : active;

  function openScreen(next: string) {
    setScreen(next);
    setRequestingItem(null);
    setRequestingRoom(null);
    setRequestNotice('');
    setHistoryId(null);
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
        <nav aria-label="Main navigation" ref={navRef}>
          {MENU[account.role].map((item) => (
            <button
              key={item}
              type="button"
              className="nav-item"
              aria-current={item === active ? 'page' : undefined}
              onClick={() => openScreen(item)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d={NAV_ICON[item]} />
              </svg>
              {item}
            </button>
          ))}
        </nav>
        <div className="account">
          <span
            className={`avatar ${isStaff ? 'staff' : ''}`.trim()}
            aria-hidden="true"
          >
            {initials(account.displayName)}
          </span>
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
              setRequestingRoom(null);
              setScheduleSelection(undefined);
              setRequestNotice('');
              setHistoryId(null);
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
                setMyTab('Equipment');
                setScreen('My requests');
              }}
            />
          ) : (
            <EquipmentCatalog onSelect={setRequestingItem} />
          )
        ) : account.role === 'BORROWER' && active === 'My requests' ? (
          historyId ? (
            <RequestDetails
              id={historyId}
              viewer="BORROWER"
              onBack={() => setHistoryId(null)}
            />
          ) : (
            <>
              <div className="actions" role="group" aria-label="Request type">
                {(['Equipment', 'Rooms'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    className={`btn ${tab === myTab ? '' : 'outline'}`.trim()}
                    aria-pressed={tab === myTab}
                    onClick={() => {
                      setMyTab(tab);
                      setRequestNotice('');
                    }}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              {myTab === 'Equipment' ? (
                <MyEquipmentRequests
                  notice={requestNotice}
                  onOpenHistory={(id) => {
                    setRequestNotice('');
                    setHistoryId(id);
                  }}
                />
              ) : (
                <MyRoomBookings
                  notice={requestNotice}
                  onOpenHistory={(id) => {
                    setRequestNotice('');
                    setHistoryId(id);
                  }}
                />
              )}
            </>
          )
        ) : active === 'Room schedule' ? (
          requestingRoom ? (
            <RequestRoomForm
              schedule={requestingRoom}
              onBack={() => setRequestingRoom(null)}
              onSubmitted={() => {
                setRequestingRoom(null);
                setRequestNotice(BOOKING_NOTICE);
                setMyTab('Rooms');
                setScreen('My requests');
              }}
            />
          ) : (
            <RoomSchedule
              initial={scheduleSelection}
              onRequest={
                account.role === 'BORROWER'
                  ? (schedule) => {
                      setScheduleSelection({
                        roomId: schedule.room.id,
                        date: schedule.date,
                      });
                      setRequestingRoom(schedule);
                    }
                  : undefined
              }
            />
          )
        ) : isStaff && active === 'Catalogue' ? (
          <ManageResources key="catalogue" readOnly />
        ) : isStaff && active === 'Manage resources' ? (
          <ManageResources key="manage" />
        ) : account.role === 'ADMIN' && active === 'Accounts' ? (
          <Accounts ownId={account.id} />
        ) : isStaff && active === 'Equipment requests' ? (
          <StaffEquipmentRequests role={account.role} />
        ) : isStaff && active === 'Handover and returns' ? (
          <HandoverAndReturns />
        ) : isStaff && active === 'Room requests' ? (
          <StaffRoomRequests />
        ) : isStaff && active === 'Request history' ? (
          <RequestHistory isAdmin={account.role === 'ADMIN'} />
        ) : null}
      </main>
    </div>
  );
}

export default App;
