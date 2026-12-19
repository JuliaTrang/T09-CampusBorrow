import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { mockFetch, sent, type Reply } from '../../../test/fetch';
import type { EquipmentRequest } from './api';
import { MyEquipmentRequests } from './BorrowerEquipment';

const approved: EquipmentRequest = {
  id: '017a6c24-effc-40e7-adef-c2576d1a1f4d',
  status: 'APPROVED',
  version: 2,
  purpose: 'Classroom presentation',
  proposedPickupAt: '2030-01-10T02:00:00.000Z',
  confirmedPickupAt: '2030-01-10T02:00:00.000Z',
  returnDueAt: '2030-01-11T11:00:00.000Z',
  collectBefore: '2030-01-11T02:00:00.000Z',
  decisionReason: null,
  borrower: 'borrower1',
  item: { code: 'EQ-001', name: 'Projector Epson' },
};

function serve(cancelReply: Reply = { status: 201, body: approved }) {
  return mockFetch((url, init) => {
    if (url === '/api/equipment-requests' && !init?.method) {
      return { status: 200, body: [approved] };
    }
    if (url.endsWith('/cancel')) return cancelReply;
    return undefined;
  });
}

async function openPanel() {
  render(<MyEquipmentRequests />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Cancel request' }),
  );
  return screen.getByRole('form', { name: 'Confirm cancellation' });
}

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('S10 cancel request (UC-15)', () => {
  it('opens the confirm panel without sending anything', async () => {
    const fetchMock = serve();
    const panel = await openPanel();

    expect(panel).toHaveTextContent('Cancellation reason');
    expect(sent(fetchMock, 'POST')).toHaveLength(0);
  });

  it('requires a reason of 1–500 characters before posting', async () => {
    const fetchMock = serve();
    await openPanel();
    const reason = screen.getByLabelText(/Cancellation reason/);
    const confirm = screen.getByRole('button', {
      name: 'Confirm cancellation',
    });

    fireEvent.change(reason, { target: { value: '   ' } });
    fireEvent.click(confirm);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a cancellation reason of 1–500 characters.',
    );

    fireEvent.change(reason, { target: { value: 'x'.repeat(501) } });
    fireEvent.click(confirm);
    expect(screen.getByRole('alert')).toHaveTextContent('1–500 characters');
    expect(sent(fetchMock, 'POST')).toHaveLength(0);
  });

  it('posts the trimmed reason only after Confirm cancellation', async () => {
    const fetchMock = serve();
    await openPanel();

    fireEvent.change(screen.getByLabelText(/Cancellation reason/), {
      target: { value: '  Presentation moved online  ' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm cancellation' }),
    );

    expect(await screen.findByText('Request cancelled')).toBeInTheDocument();
    const [[url, init]] = sent(fetchMock, 'POST');
    expect(url).toBe(`/api/equipment-requests/${approved.id}/cancel`);
    expect(JSON.parse(String(init?.body))).toEqual({
      reason: 'Presentation moved online',
    });
  });

  it('shows a 409 as an error and reloads, never as success', async () => {
    const fetchMock = serve({
      status: 409,
      body: { message: 'This request cannot be cancelled.' },
    });
    await openPanel();

    fireEvent.change(screen.getByLabelText(/Cancellation reason/), {
      target: { value: 'Not needed' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm cancellation' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This request cannot be cancelled.',
    );
    expect(screen.queryByText('Request cancelled')).not.toBeInTheDocument();
    expect(sent(fetchMock, 'GET').length).toBeGreaterThanOrEqual(2);
  });
});

describe('S10 loan states (FR-03-12, FR-04-06)', () => {
  it('shows On loan, Overdue and Returned without a cancel action', async () => {
    mockFetch(() => ({
      status: 200,
      body: [
        {
          ...approved,
          status: 'ON_LOAN',
          handedOverAt: '2030-01-10T02:10:00.000Z',
          overdue: true,
        },
        {
          ...approved,
          id: 'b2c7a1e0-0000-4000-8000-000000000002',
          status: 'ON_LOAN',
          handedOverAt: '2030-01-10T02:10:00.000Z',
          overdue: false,
        },
        {
          ...approved,
          id: 'b2c7a1e0-0000-4000-8000-000000000003',
          status: 'RETURNED',
          returnedAt: '2030-01-11T03:00:00.000Z',
        },
      ],
    }));
    render(<MyEquipmentRequests />);

    expect(await screen.findByText('On loan · Overdue')).toBeInTheDocument();
    expect(screen.getByText(/The return deadline has passed/)).toBeVisible();
    expect(screen.getByText('On loan')).toBeInTheDocument();
    expect(screen.getByText('Returned')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Cancel request' }),
    ).not.toBeInTheDocument();
  });
});
