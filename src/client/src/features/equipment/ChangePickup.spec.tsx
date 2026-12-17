import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { mockFetch, sent, type Reply } from '../../../test/fetch';
import type { EquipmentRequest } from './api';
import { StaffEquipmentRequests } from './StaffEquipmentRequests';

const approved: EquipmentRequest = {
  id: '017a6c24-effc-40e7-adef-c2576d1a1f4d',
  status: 'APPROVED',
  version: 4,
  purpose: 'Classroom presentation',
  proposedPickupAt: '2030-01-10T02:00:00.000Z',
  confirmedPickupAt: '2030-01-10T02:00:00.000Z',
  returnDueAt: '2030-01-11T11:00:00.000Z',
  collectBefore: '2030-01-11T02:00:00.000Z',
  decisionReason: null,
  borrower: 'borrower1',
  item: { code: 'EQ-001', name: 'Projector Epson' },
  itemStatus: 'IN_SERVICE',
  itemOccupancy: 'APPROVED',
};

function serve() {
  return mockFetch((url, init) => {
    if (url === '/api/equipment-requests' && !init?.method) {
      return { status: 200, body: [approved] };
    }
    if (url.endsWith('/pickup')) return { status: 201, body: approved };
    return undefined;
  });
}

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('S05 change pickup (S05-06)', () => {
  it('is shown to a Resource Manager', async () => {
    serve();
    render(<StaffEquipmentRequests role="RESOURCE_MANAGER" />);

    expect(
      await screen.findByRole('region', { name: 'Change pickup' }),
    ).toBeInTheDocument();
  });

  it('is not shown to an Admin', async () => {
    serve();
    render(<StaffEquipmentRequests role="ADMIN" />);

    await screen.findByText('No requests to display.');
    expect(
      screen.queryByRole('region', { name: 'Change pickup' }),
    ).not.toBeInTheDocument();
  });

  it('asks for confirmation and sends nothing when declined', async () => {
    const fetchMock = serve();
    jest.spyOn(window, 'confirm').mockReturnValue(false);
    render(<StaffEquipmentRequests role="RESOURCE_MANAGER" />);

    fireEvent.change(await screen.findByLabelText(/New confirmed pickup/), {
      target: { value: '2030-01-10T15:00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change pickup' }));

    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(sent(fetchMock, 'POST')).toHaveLength(0);
  });

  it('sends the new pickup with the version it was shown', async () => {
    const fetchMock = serve();
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<StaffEquipmentRequests role="RESOURCE_MANAGER" />);

    fireEvent.change(await screen.findByLabelText(/New confirmed pickup/), {
      target: { value: '2030-01-10T15:00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change pickup' }));

    await screen.findByText(/Pickup changed/);
    const [[url, init]] = sent(fetchMock, 'POST');
    expect(url).toBe(`/api/equipment-requests/${approved.id}/pickup`);
    expect(JSON.parse(String(init?.body))).toEqual({
      newPickupAt: '2030-01-10T08:00:00.000Z',
      expectedVersion: 4,
    });
  });

  it('shows a 409 as an error, reloads and stays usable when the version is unchanged', async () => {
    const replies: Reply[] = [
      { status: 409, body: { message: 'This request changed.' } },
      { status: 201, body: approved },
    ];
    const fetchMock = mockFetch((url, init) => {
      if (url === '/api/equipment-requests' && !init?.method) {
        return { status: 200, body: [approved] };
      }
      if (url.endsWith('/pickup')) return replies.shift();
      return undefined;
    });
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<StaffEquipmentRequests role="RESOURCE_MANAGER" />);

    fireEvent.change(await screen.findByLabelText(/New confirmed pickup/), {
      target: { value: '2030-01-10T15:00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change pickup' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pickup not changed',
    );
    await waitFor(() => expect(sent(fetchMock, 'GET')).toHaveLength(2));

    const retry = screen.getByRole('button', { name: 'Change pickup' });
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);

    expect(await screen.findByText(/Pickup changed/)).toBeInTheDocument();
    expect(sent(fetchMock, 'POST')).toHaveLength(2);
  });
});
