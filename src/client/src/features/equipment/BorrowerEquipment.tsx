import { useEffect, useState, type FormEvent } from 'react';
import {
  listItems,
  listRequests,
  show,
  submitRequest,
  toIso,
  type EquipmentRequest,
  type Item,
} from './api';

// Equipment part of S03 Catalog plus S04 Equipment request.
export function EquipmentCatalog({ onSubmitted }: { onSubmitted: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Item | null>(null);

  useEffect(() => {
    listItems()
      .then(setItems)
      .catch((failure: Error) => setError(failure.message));
  }, []);

  if (selected) {
    return (
      <RequestForm
        item={selected}
        onBack={() => setSelected(null)}
        onSubmitted={onSubmitted}
      />
    );
  }
  if (error) return <p role="alert">{error}</p>;
  if (!items) return <p>Loading…</p>;
  if (items.length === 0) return <p>No equipment to display.</p>;

  return (
    <table>
      <thead>
        <tr>
          <th>Code</th>
          <th>Name</th>
          <th>Location</th>
          <th>Status</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const status =
            item.operationalStatus === 'OUT_OF_SERVICE'
              ? 'Out of service'
              : item.occupied
                ? 'Not available now'
                : 'Available';
          return (
            <tr key={item.id}>
              <td>{item.code}</td>
              <td>{item.name}</td>
              <td>{item.location}</td>
              <td>{status}</td>
              <td>
                <button
                  disabled={status !== 'Available'}
                  onClick={() => setSelected(item)}
                >
                  Request
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function RequestForm({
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
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!window.confirm(`Request ${item.code} ${item.name}?`)) return;
    setBusy(true);
    setError('');
    try {
      await submitRequest({
        resourceId: item.id,
        purpose,
        proposedPickupAt: toIso(pickup),
        returnDueAt: toIso(returnDue),
      });
      onSubmitted();
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <h2>
        {item.code} – {item.name}
      </h2>
      <p>Collect at: {item.location}</p>
      <label>
        Purpose
        <textarea
          value={purpose}
          onChange={(event) => setPurpose(event.target.value)}
          maxLength={500}
          required
        />
      </label>
      <label>
        Proposed pickup
        <input
          type="datetime-local"
          value={pickup}
          onChange={(event) => setPickup(event.target.value)}
          required
        />
      </label>
      <label>
        Return deadline
        <input
          type="datetime-local"
          value={returnDue}
          min={pickup}
          onChange={(event) => setReturnDue(event.target.value)}
          required
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        <button type="button" onClick={onBack}>
          Back to catalog
        </button>
        <button disabled={busy}>Submit request</button>
      </div>
    </form>
  );
}

// Equipment part of S10 My requests.
export function MyEquipmentRequests() {
  const [requests, setRequests] = useState<EquipmentRequest[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    listRequests()
      .then(setRequests)
      .catch((failure: Error) => setError(failure.message));
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (!requests) return <p>Loading…</p>;
  if (requests.length === 0) return <p>You have no equipment requests.</p>;

  return (
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th>Status</th>
          <th>Pickup</th>
          <th>Collect before</th>
          <th>Return deadline</th>
          <th>Reason</th>
        </tr>
      </thead>
      <tbody>
        {requests.map((request) => (
          <tr key={request.id}>
            <td>
              {request.item.code} – {request.item.name}
            </td>
            <td>{request.status}</td>
            <td>
              {show(request.confirmedPickupAt ?? request.proposedPickupAt)}
            </td>
            <td>{show(request.collectBefore)}</td>
            <td>{show(request.returnDueAt)}</td>
            <td>{request.decisionReason ?? ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
