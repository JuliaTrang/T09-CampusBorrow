import { jest } from '@jest/globals';

export type Reply = { status: number; body?: unknown };
type Route = (url: string, init?: RequestInit) => Reply | undefined;

// Replaces global fetch with a mock that answers from the given route
// function; an unmatched request fails the test loudly. Only the parts of
// Response that the client reads are provided (jsdom has no Response).
export function mockFetch(route: Route) {
  const fetchMock = jest.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const reply = route(url, init);
      if (!reply) {
        throw new Error(`Unexpected fetch ${init?.method ?? 'GET'} ${url}`);
      }
      return {
        ok: reply.status >= 200 && reply.status < 300,
        status: reply.status,
        json: async () => reply.body ?? {},
      } as Response;
    },
  );
  globalThis.fetch = fetchMock as typeof fetch;
  return fetchMock;
}

// Requests sent with the given method, as [url, init] pairs.
export const sent = (fetchMock: ReturnType<typeof mockFetch>, method: string) =>
  fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === method);
