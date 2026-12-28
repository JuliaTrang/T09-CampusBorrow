export interface Item {
  id: string;
  code: string;
  name: string;
  location: string;
  operationalStatus: 'IN_SERVICE' | 'OUT_OF_SERVICE';
  occupied: boolean;
  // Why it is occupied, without saying by whom (FR-02-04).
  usage?: 'RESERVED' | 'ON_LOAN' | null;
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
  handedOverAt?: string | null;
  returnedAt?: string | null;
  // Derived by the server: On loan and strictly past the return deadline (FR-04-05).
  overdue?: boolean;
  decisionReason: string | null;
  cancellationReason?: string | null;
  borrower: string;
  item: { code: string; name: string };
  borrowerActive?: boolean;
  itemStatus?: string;
  itemOccupancy?: string | null;
}

export function usageLabel(item: Item): string {
  if (item.usage) return item.usage === 'ON_LOAN' ? 'On loan' : 'Reserved';
  return item.occupied ? 'Reserved or on loan' : 'Not reserved';
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// Throws the server's message, so a failure is never shown as success (S04-07).
export async function apiCall<T>(
  url: string,
  init?: RequestInit,
  forbidden = 'You are not allowed to do this.',
): Promise<T> {
  const response = await fetch(url, {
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
    throw new ApiError(
      response.status === 403
        ? forbidden
        : (message ?? `Error ${response.status}`),
      response.status,
    );
  }
  return body as T;
}

const call = <T>(path: string, init?: RequestInit, forbidden?: string) =>
  apiCall<T>(`/api/equipment-requests${path}`, init, forbidden);

export const listItems = () => call<Item[]>('/items');
export const listRequests = () => call<EquipmentRequest[]>('');

export const submitRequest = (input: {
  resourceId: string;
  purpose: string;
  proposedPickupAt: string;
  returnDueAt: string;
}) =>
  call<EquipmentRequest>(
    '',
    { method: 'POST', body: JSON.stringify(input) },
    'This item cannot be requested.',
  );

export const cancelRequest = (id: string, reason: string) =>
  call<EquipmentRequest>(`/${id}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });

// Resource Manager only; the server answers 403 to an Admin or Borrower (S05-06).
export const changePickup = (
  id: string,
  input: { newPickupAt: string; expectedVersion: number },
) =>
  call<EquipmentRequest>(
    `/${id}/pickup`,
    { method: 'POST', body: JSON.stringify(input) },
    'Only a Resource Manager can change the pickup.',
  );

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

// S06: RM or Admin only.
export const listOverdue = () => call<EquipmentRequest[]>('/overdue');

export const recordHandover = (id: string) =>
  call<EquipmentRequest>(`/${id}/handover`, { method: 'POST' });

// Sent only after staff confirm physical receipt (S06-04).
export const recordReturn = (id: string) =>
  call<EquipmentRequest>(`/${id}/return`, {
    method: 'POST',
    body: JSON.stringify({ receiptConfirmed: true }),
  });

const UTC7_DISPLAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const UTC7_INPUT_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// Treat <input type="datetime-local"> values as UTC+7 regardless of browser zone (G02).
export function toIso(local: string): string {
  if (!local) return '';
  const hasOffset = /(?:[zZ]|[+-]\d{2}:\d{2})$/.test(local);
  const date = new Date(hasOffset ? local : `${local}+07:00`);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

export function toUtc7Input(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(
    UTC7_INPUT_PARTS.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function show(iso: string | null): string {
  if (!iso) return '–';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '–' : UTC7_DISPLAY.format(date);
}

// Preview min(confirmedPickup + 24h, returnDueAt) in UTC+7 (S05-07).
export function collectBeforePreview(
  pickupLocal: string,
  returnDueAt: string,
): string | null {
  const pickupIso = toIso(pickupLocal);
  if (!pickupIso) return null;
  const pickupMs = new Date(pickupIso).getTime();
  const returnMs = new Date(returnDueAt).getTime();
  if (Number.isNaN(pickupMs) || Number.isNaN(returnMs)) return null;
  return new Date(
    Math.min(pickupMs + 24 * 60 * 60 * 1000, returnMs),
  ).toISOString();
}

export function shortId(id: string): string {
  return id.length > 9 ? `${id.slice(0, 4)}…${id.slice(-4)}` : id;
}
