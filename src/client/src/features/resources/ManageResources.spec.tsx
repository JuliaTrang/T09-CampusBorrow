import { afterEach, describe, expect, it } from '@jest/globals';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { mockFetch, sent, type Reply } from '../../../test/fetch';
import type { Resource } from './api';
import { ManageResources } from './ManageResources';

const camera: Resource = {
  id: 'r1',
  code: 'EQ-002',
  type: 'EQUIPMENT',
  name: 'Camera',
  location: 'Desk 1',
  description: '',
  capacity: null,
  visibility: 'VISIBLE',
  operationalStatus: 'IN_SERVICE',
  outOfServiceReason: null,
  version: 3,
  usage: 'ON_LOAN',
};

const serve = (reply: Reply = { status: 201, body: camera }, total = 1) =>
  mockFetch((url, init) =>
    url.startsWith('/api/resources?') && !init?.method
      ? { status: 200, body: { items: [camera], page: 1, pageSize: 20, total } }
      : reply,
  );

const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

afterEach(cleanup);

describe('S14 Manage resources', () => {
  it('shows In service and On loan separately (AC-02-04)', async () => {
    serve();
    render(<ManageResources />);
    expect(await screen.findByText('On loan')).toBeInTheDocument();
    expect(screen.getAllByText('In service').length).toBeGreaterThan(1);
  });

  it('requires a reason to set Out of service and sends the version (BR-16, BR-17)', async () => {
    const fetchMock = serve();
    render(<ManageResources />);
    await screen.findByText('On loan');
    click('Set out of service');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a reason');
    expect(sent(fetchMock, 'POST')).toHaveLength(0);

    fireEvent.change(screen.getByLabelText(/Reason or note/), {
      target: { value: 'Broken lens' },
    });
    click('Set out of service');
    expect(await screen.findByText(/is now Out of service/)).toBeVisible();
    const [[url, init]] = sent(fetchMock, 'POST');
    expect(url).toBe('/api/resources/r1/status');
    expect(JSON.parse(String(init?.body))).toEqual({
      status: 'OUT_OF_SERVICE',
      reason: 'Broken lens',
      expectedVersion: 3,
    });
  });

  it('reports a stale save and reloads the list (BR-17)', async () => {
    const fetchMock = serve({ status: 409, body: { message: 'Changed.' } });
    render(<ManageResources />);
    await screen.findByText('On loan');
    click('Save details');
    expect(await screen.findByRole('alert')).toHaveTextContent('Changed.');
    await waitFor(() => expect(sent(fetchMock, 'GET')).toHaveLength(2));
  });

  it('creates a room with a numeric capacity', async () => {
    const fetchMock = serve();
    render(<ManageResources />);
    await screen.findByText('On loan');
    click('New resource');
    fireEvent.change(
      screen.getByLabelText('Type', { selector: 'form select' }),
      {
        target: { value: 'ROOM' },
      },
    );
    fireEvent.change(screen.getByLabelText('Capacity'), {
      target: { value: '25' },
    });
    fireEvent.submit(screen.getByRole('form', { name: 'Create resource' }));
    expect(await screen.findByText(/Created EQ-002/)).toBeInTheDocument();
    expect(sent(fetchMock, 'POST')[0][1]?.body).toContain('"capacity":25');
  });

  it('pages the list and restarts at page 1 when a filter changes (BR-14)', async () => {
    const fetchMock = serve(undefined, 21);
    render(<ManageResources />);
    await screen.findByText('On loan');
    click('Next page');
    fireEvent.change(screen.getByLabelText('Visibility'), {
      target: { value: 'HIDDEN' },
    });
    await waitFor(() => {
      const urls = sent(fetchMock, 'GET').map(([url]) => String(url));
      expect(urls.at(-2)).toContain('page=2');
      expect(urls.at(-1)).toContain('visibility=HIDDEN');
      expect(urls.at(-1)).toContain('page=1');
    });
  });

  it('has no edit controls as the staff catalogue', async () => {
    serve();
    render(<ManageResources readOnly />);
    await screen.findByText('On loan');
    expect(screen.queryByRole('button', { name: 'Save details' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New resource' })).toBeNull();
  });
});
