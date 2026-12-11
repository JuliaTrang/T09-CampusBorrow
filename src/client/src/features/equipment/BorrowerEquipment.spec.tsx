import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { mockFetch, sent } from '../../../test/fetch';
import type { Item } from './api';
import { EquipmentCatalog, RequestEquipmentForm } from './BorrowerEquipment';

const item: Item = {
  id: '6f1c2a10-0000-4000-8000-000000000003',
  code: 'EQ-003',
  name: 'Laptop Dell',
  location: 'Store A',
  operationalStatus: 'IN_SERVICE',
  occupied: false,
};

function fillForm() {
  fireEvent.change(screen.getByLabelText(/Purpose/), {
    target: { value: 'Thesis defence rehearsal' },
  });
  fireEvent.change(screen.getByLabelText(/Proposed pickup/), {
    target: { value: '2030-01-10T09:00' },
  });
  fireEvent.change(screen.getByLabelText(/Return deadline/), {
    target: { value: '2030-01-11T18:00' },
  });
}

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('S04 Request equipment', () => {
  it('sends nothing when the confirmation is cancelled', () => {
    const fetchMock = mockFetch(() => ({ status: 201, body: {} }));
    jest.spyOn(window, 'confirm').mockReturnValue(false);
    const onSubmitted = jest.fn();
    render(
      <RequestEquipmentForm
        item={item}
        onBack={() => {}}
        onSubmitted={onSubmitted}
      />,
    );

    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }));

    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onSubmitted).not.toHaveBeenCalled();
  });

  it('shows a server error as an alert, never as success', async () => {
    const fetchMock = mockFetch(() => ({
      status: 500,
      body: { message: 'The request could not be saved.' },
    }));
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    const onSubmitted = jest.fn();
    render(
      <RequestEquipmentForm
        item={item}
        onBack={() => {}}
        onSubmitted={onSubmitted}
      />,
    );

    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The request could not be saved.',
    );
    expect(sent(fetchMock, 'POST')).toHaveLength(1);
    expect(onSubmitted).not.toHaveBeenCalled();
    expect(screen.queryByText(/Request submitted/)).not.toBeInTheDocument();
  });
});

describe('Out of service badge (S03, S04)', () => {
  const broken: Item = {
    ...item,
    id: '6f1c2a10-0000-4000-8000-000000000004',
    code: 'EQ-004',
    name: 'Microphone Shure',
    operationalStatus: 'OUT_OF_SERVICE',
  };

  it('has its own tone in the catalogue, not the Pending one', async () => {
    mockFetch(() => ({ status: 200, body: [broken] }));
    render(<EquipmentCatalog onSelect={() => {}} />);

    const badge = await screen.findByText(/Out of service/);
    expect(badge).toHaveClass('badge', 'oos');
    expect(badge).not.toHaveClass('warn');
  });

  it('has its own tone on the request form, not the Pending one', () => {
    render(
      <RequestEquipmentForm
        item={broken}
        onBack={() => {}}
        onSubmitted={() => {}}
      />,
    );

    const badge = screen.getByText('Out of service');
    expect(badge).toHaveClass('badge', 'oos');
    expect(badge).not.toHaveClass('warn');
  });
});
