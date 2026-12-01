import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { searchItems } from '../api/items';
import ItemSearchBar from './ItemSearchBar';

jest.mock('../api/items', () => ({
  searchItems: jest.fn()
}));

test('refreshes search results when inventory changes', async () => {
  searchItems
    .mockResolvedValueOnce([{ id: 'item-1', name: 'Old name', locationId: 'garage' }])
    .mockResolvedValueOnce([{ id: 'item-1', name: 'New name', locationId: 'garage' }]);

  const inventory = [{
    id: 'garage',
    name: 'Garage',
    children: [],
    items: [{ id: 'item-1', name: 'Old name' }]
  }];
  const { rerender } = render(
    <ItemSearchBar inventory={inventory} onSelectResult={jest.fn()} />
  );

  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'name' }
  });

  expect(await screen.findByText('Old name')).toBeInTheDocument();
  expect(searchItems).toHaveBeenCalledTimes(1);

  rerender(
    <ItemSearchBar
      inventory={[{
        ...inventory[0],
        items: [{ id: 'item-1', name: 'New name' }]
      }]}
      onSelectResult={jest.fn()}
    />
  );

  await waitFor(() => {
    expect(searchItems).toHaveBeenCalledTimes(2);
    expect(screen.getByText('New name')).toBeInTheDocument();
  });
  expect(screen.queryByText('Old name')).not.toBeInTheDocument();
});

test('displays item quantities in search results', async () => {
  searchItems.mockReset();
  searchItems.mockResolvedValue([
    { id: '1000', name: 'AA Batteries', quantity: 1, locationId: 'room' },
    { id: '1001', name: 'AAA Batteries', quantity: 5, locationId: 'room' }
  ]);

  const inventory = [
    {
      id: 'room',
      name: 'Room',
      children: [],
      items: [
        { id: '1000', name: 'AA Batteries', quantity: 1 },
        { id: '1001', name: 'AAA Batteries', quantity: 5 }
      ]
    }
  ];

  render(
    <ItemSearchBar
      inventory={inventory}
      onSelectResult={jest.fn()}
    />
  );

  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'Batteries' }
  });

  const aaResult = (await screen.findByText('AA Batteries')).closest('button');
  const aaaResult = screen.getByText('AAA Batteries').closest('button');

  expect(within(aaResult).getByText('×1')).toBeInTheDocument();
  expect(within(aaaResult).getByText('×5')).toBeInTheDocument();
});

test('displays non-empty item descriptions in search results', async () => {
  const description = 'Rechargeable batteries\nStored in a plastic case';

  const items = [
    {
      id: '1000',
      name: 'AA Batteries',
      quantity: 5,
      description,
      locationId: 'room'
    },
    {
      id: '1001',
      name: 'AAA Batteries',
      quantity: 1,
      description: null,
      locationId: 'room'
    },
    {
      id: '1002',
      name: 'C Batteries',
      quantity: 1,
      description: '',
      locationId: 'room'
    },
    {
      id: '1003',
      name: 'D Batteries',
      quantity: 2,
      description: '   ',
      locationId: 'room'
    }
  ];

  const inventory = [
    {
      id: 'room',
      name: 'Room',
      items,
      children: []
    }
  ];

  searchItems.mockReset();
  searchItems.mockResolvedValue(items);

  render(
    <ItemSearchBar
      inventory={inventory}
      onSelectResult={jest.fn()}
    />
  );

  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'Batteries' }
  });

  const descriptionElement = await screen.findByText(description, {
    normalizer: text => text
  });

  expect(descriptionElement).toBeInTheDocument();
  expect(descriptionElement.textContent).toBe(description);
  expect(descriptionElement).toHaveClass('inventory-item-description');

  const aaResult = screen.getByText('AA Batteries').closest('button');
  const aaaResult = screen.getByText('AAA Batteries').closest('button');
  const cResult = screen.getByText('C Batteries').closest('button');
  const dResult = screen.getByText('D Batteries').closest('button');

  expect(within(aaResult).getByText('×5')).toBeInTheDocument();
  expect(within(aaaResult).getByText('×1')).toBeInTheDocument();
  expect(within(cResult).getByText('×1')).toBeInTheDocument();
  expect(within(dResult).getByText('×2')).toBeInTheDocument();

  expect(aaResult).toContainElement(descriptionElement);
  expect(aaaResult.querySelector('.inventory-item-description')).toBeNull();
  expect(cResult.querySelector('.inventory-item-description')).toBeNull();
  expect(dResult.querySelector('.inventory-item-description')).toBeNull();

  const descriptionElements = document.querySelectorAll('.inventory-item-description');

  expect(descriptionElements).toHaveLength(1);
});