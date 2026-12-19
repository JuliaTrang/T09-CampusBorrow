import type { Role } from '../auth/api';
import { ApiError, show } from '../equipment/api';

export interface HistoryEvent {
  id: string;
  eventType: string;
  occurredAt: string;
  targetType: 'ACCOUNT' | 'RESOURCE' | 'EQUIPMENT_REQUEST' | 'ROOM_BOOKING';
  targetId: string;
  // Account events only; the server sends them to Admins alone.
  targetName?: string | null;
  resource: { code: string; name: string } | null;
  fromState: string | null;
  toState: string | null;
  reason: string | null;
  details: Record<string, unknown> | null;
  // null is the system; a Borrower sees other actors without a name (S10a).
  actor: { role: Role; name: string | null; self: boolean } | null;
}

export interface HistoryPage {
  items: HistoryEvent[];
  page: number;
  pageSize: number;
  total: number;
}

interface RequestSummary {
  id: string;
  status: string;
  purpose: string;
  borrower: string;
  resource: { code: string; name: string };
  createdAt: string;
  decidedAt: string | null;
  decisionReason: string | null;
  cancellationReason: string | null;
}

export type RequestDetail = {
  request:
    | (RequestSummary & {
        kind: 'EQUIPMENT';
        overdue: boolean;
        proposedPickupAt: string;
        confirmedPickupAt: string | null;
        collectBefore: string | null;
        returnDueAt: string;
        handedOverAt: string | null;
        returnedAt: string | null;
        cancellationCause: string | null;
      })
    | (RequestSummary & {
        kind: 'ROOM';
        bookingDate: string;
        firstPeriod: string;
        lastPeriod: string;
        startAt: string;
        endAt: string;
        headcount: number;
      });
  events: HistoryEvent[];
};

// A 403 never says whether the record exists (UC-21 E2).
async function get<T>(path: string): Promise<T> {
  const response = await fetch(`/api/history${path}`).catch(() => {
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
        ? 'You are not allowed to view this history.'
        : response.status === 404
          ? 'This request was not found.'
          : (message ?? `Error ${response.status}`),
      response.status,
    );
  }
  return body as T;
}

export const listHistory = (page: number) => get<HistoryPage>(`?page=${page}`);

export const requestHistory = (id: string) =>
  get<RequestDetail>(`/requests/${id}`);

const EVENT_LABEL: Record<string, string> = {
  EQ_REQUEST_SUBMITTED: 'Submitted',
  EQ_REQUEST_APPROVED: 'Approved',
  EQ_REQUEST_REJECTED: 'Rejected',
  EQ_REQUEST_AUTO_REJECTED: 'Rejected by the system',
  PICKUP_CHANGED: 'Pickup changed',
  EQ_REQUEST_CANCELLED: 'Cancelled',
  EQ_REQUEST_EXPIRED: 'Expired, not collected',
  HANDOVER_RECORDED: 'Handover recorded',
  RETURN_RECORDED: 'Return recorded',
  BOOKING_SUBMITTED: 'Booking submitted',
  BOOKING_APPROVED: 'Booking approved',
  BOOKING_REJECTED: 'Booking rejected',
  BOOKING_CANCELLED: 'Booking cancelled',
  STATE_CORRECTED: 'State corrected',
  VISIBILITY_CHANGED: 'Visibility changed',
  OPERATIONAL_STATUS_CHANGED: 'Service status changed',
};

// ON_LOAN → "On loan"; used for event types and states without a fixed label.
export function humanize(code: string): string {
  const text = code.toLowerCase().replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Same tones as S10 My requests; other states (account, resource) stay neutral.
const STATE_TONE: Record<string, string> = {
  PENDING: 'warn',
  APPROVED: '',
  ON_LOAN: 'neutral',
  RETURNED: '',
  REJECTED: 'bad',
  CANCELLED: 'muted',
  EXPIRED: 'muted',
};

export function stateBadge(state: string) {
  return { label: humanize(state), tone: STATE_TONE[state] ?? 'muted' };
}

const when = (value: unknown) =>
  typeof value === 'string' ? show(value) : '–';

// The event name plus the times it set, e.g. "Approved · pickup 15 Dec 2026, 08:00" (S12).
export function eventLabel(event: HistoryEvent): string {
  const label = EVENT_LABEL[event.eventType] ?? humanize(event.eventType);
  const details = event.details ?? {};
  if (event.eventType === 'EQ_REQUEST_APPROVED' && details.confirmedPickupAt) {
    return `${label} · pickup ${when(details.confirmedPickupAt)}`;
  }
  if (event.eventType === 'PICKUP_CHANGED') {
    return `${label} · ${when(details.oldPickupAt)} → ${when(details.newPickupAt)}`;
  }
  return label;
}

const ROLE_LABEL: Record<Role, string> = {
  BORROWER: 'Borrower',
  RESOURCE_MANAGER: 'Resource Manager',
  ADMIN: 'Admin',
};

const ROLE_SHORT: Record<Role, string> = {
  BORROWER: 'Borrower',
  RESOURCE_MANAGER: 'RM',
  ADMIN: 'Admin',
};

export function actorLabel(actor: HistoryEvent['actor']): string {
  if (!actor) return 'System';
  if (actor.self) return 'You';
  if (!actor.name) return ROLE_LABEL[actor.role];
  return `${actor.name} (${ROLE_SHORT[actor.role]})`;
}
