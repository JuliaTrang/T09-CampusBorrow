import { apiCall } from '../equipment/api';

export interface Room {
  id: string;
  code: string;
  name: string;
  location: string;
  capacity: number;
  operationalStatus: 'IN_SERVICE' | 'OUT_OF_SERVICE';
  // Staff only (FR-02-06).
  visibility?: 'VISIBLE' | 'HIDDEN';
}

export interface Period {
  code: string;
  session: 'MORNING' | 'AFTERNOON';
  start: string;
  end: string;
}

export interface Interval {
  startAt: string;
  endAt: string;
  firstPeriod: string;
  lastPeriod: string;
}

export interface Schedule {
  room: Room;
  date: string;
  periods: Period[];
  bookings: Interval[];
}

export interface RoomBooking extends Interval {
  id: string;
  status: string;
  version: number;
  bookingDate: string;
  headcount: number;
  purpose: string;
  decisionReason: string | null;
  cancellationReason: string | null;
  borrower: string;
  room: { code: string; name: string };
  // Staff only (S09-02); approval sends roomVersion back (FR-07-04).
  roomVersion?: number;
  roomCapacity?: number;
  roomVisibility?: string;
  roomStatus?: string;
  overlapsApproved?: boolean;
}

const call = <T>(path: string, init?: RequestInit, forbidden?: string) =>
  apiCall<T>(`/api/room-bookings${path}`, init, forbidden);

export const listRooms = () => call<Room[]>('/rooms');

export const getSchedule = (roomId: string, date: string) =>
  call<Schedule>(
    `/rooms/${roomId}/schedule?date=${encodeURIComponent(date)}`,
    undefined,
    'This room is not available.',
  );

export const listBookings = () => call<RoomBooking[]>('');

// The mutations answer with the stored row, not the list shape above. The
// screens do not read it; they reload the list.
export const submitBooking = (input: {
  resourceId: string;
  bookingDate: string;
  firstPeriod: string;
  lastPeriod: string;
  headcount: number;
  purpose: string;
}) =>
  call<void>(
    '',
    { method: 'POST', body: JSON.stringify(input) },
    'This room cannot be requested.',
  );

export const decideBooking = (
  id: string,
  input: {
    decision: 'APPROVE' | 'REJECT';
    expectedVersion: number;
    expectedRoomVersion?: number;
    reason?: string;
  },
) =>
  call<void>(`/${id}/decision`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const cancelBooking = (id: string, reason?: string) =>
  call<void>(`/${id}/cancel`, {
    method: 'POST',
    body: JSON.stringify(reason ? { reason } : {}),
  });

// Today's date in UTC+7 regardless of browser zone (FR-05-01, G02).
export function todayUtc7(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
}

const UTC7_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const DATE_DISPLAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export const showTime = (iso: string) => UTC7_TIME.format(new Date(iso));

export function showDate(date: string): string {
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(value.getTime()) ? date : DATE_DISPLAY.format(value);
}

// "08:15 – 10:15 (P2 – P3)"
export function showInterval(interval: Interval): string {
  const periods =
    interval.firstPeriod === interval.lastPeriod
      ? interval.firstPeriod
      : `${interval.firstPeriod} – ${interval.lastPeriod}`;
  return `${showTime(interval.startAt)} – ${showTime(interval.endAt)} (${periods})`;
}

// The start of a period on a date, in UTC+7 (BR-03).
export const periodStart = (date: string, period: Period) =>
  new Date(`${date}T${period.start}:00+07:00`);
