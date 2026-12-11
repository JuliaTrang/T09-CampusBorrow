export interface Item {
  id: string;
  code: string;
  name: string;
  location: string;
  operationalStatus: 'IN_SERVICE' | 'OUT_OF_SERVICE';
  occupied: boolean;
}

export interface EquipmentRequest {
  id: string;
  status: string;
  version: number;
  purpose: string;
  proposedPickupAt: string;
  confirmedPickupAt: string | null;
  returnDueAt: string;
  collectBefore: string | null;
  decisionReason: string | null;
  borrower: string;
  item: { code: string; name: string };
  itemStatus?: string;
  itemOccupancy?: string | null;
}

// Throws the server's message, so a failure is never shown as success (S04-07).
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/equipment-requests${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json' },
  }).catch(() => {
    throw new Error('The server could not be reached. Try again.');
  });
  const body = (await response.json().catch(() => ({}))) as {
    message?: string | string[];
  };
  if (!response.ok) {
    const message = Array.isArray(body.message)
      ? body.message.join(' ')
      : body.message;
    throw new Error(
      response.status === 403
        ? 'This item cannot be requested.'
        : (message ?? `Error ${response.status}`),
    );
  }
  return body as T;
}

export const listItems = () => call<Item[]>('/items');
export const listRequests = () => call<EquipmentRequest[]>('');

export const submitRequest = (input: {
  resourceId: string;
  purpose: string;
  proposedPickupAt: string;
  returnDueAt: string;
}) =>
  call<EquipmentRequest>('', { method: 'POST', body: JSON.stringify(input) });

export const decideRequest = (
  id: string,
  input: {
    decision: 'APPROVE' | 'REJECT';
    expectedVersion: number;
    confirmedPickupAt?: string;
    reason?: string;
  },
) =>
  call<EquipmentRequest>(`/${id}/decision`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

// <input type="datetime-local"> works in the browser's time zone (UTC+7 for users).
export const toIso = (local: string) =>
  local ? new Date(local).toISOString() : '';

export const show = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('vi-VN', {
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : '–';
