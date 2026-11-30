import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  expect(await screen.findByText('Old name (×1)')).toBeInTheDocument();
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
    expect(screen.getByText('New name (×1)')).toBeInTheDocument();
  });
  expect(screen.queryByText('Old name (×1)')).not.toBeInTheDocument();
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

  expect(await screen.findByText('AA Batteries (×1)')).toBeInTheDocument();
  expect(screen.getByText('AAA Batteries (×5)')).toBeInTheDocument();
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
  expect(descriptionElement).toHaveStyle({
    display: 'block',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere'
  });

  expect(screen.getByText('AA Batteries (×5)')).toBeInTheDocument();
  expect(screen.getByText('AAA Batteries (×1)')).toBeInTheDocument();
  expect(screen.getByText('C Batteries (×1)')).toBeInTheDocument();
  expect(screen.getByText('D Batteries (×2)')).toBeInTheDocument();

  const descriptionElements = document.querySelectorAll('span[style*="pre-wrap"]');

  expect(descriptionElements).toHaveLength(1);
});