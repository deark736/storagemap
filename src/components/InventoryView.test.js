import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import InventoryView from './InventoryView';
import * as api from '../api/locations';
import * as itemsApi from '../api/items';

jest.mock('../api/locations');
jest.mock('../api/items');

function expectItemQuantity(name, quantity) {
  const itemCard = screen.getByText(name).closest('.inventory-item-card');

  expect(itemCard).toBeInTheDocument();
  expect(within(itemCard).getByText(`×${quantity}`)).toBeInTheDocument();

  return itemCard;
}

test('creates nested locations and moves a location with its descendants and items', async () => {
  let inventory = [];
  let nextId = 1;
  let nextItemId = 1000;

  const setInventory = update => {
    inventory = typeof update === 'function' ? update(inventory) : update;
  };

  const insertNode = (nodes, parentId, newNode) => {
    if (parentId === null || parentId === undefined) {
      return [...nodes, newNode];
    }
    return nodes.map(node => {
      if (node.id === parentId) {
        return { ...node, children: [...(node.children || []), newNode] };
      }
      return {
        ...node,
        children: insertNode(node.children || [], parentId, newNode)
      };
    });
  };

  const extractNode = (nodes, targetId) => {
    let extracted = null;
    const remaining = [];
    for (const node of nodes) {
      if (node.id === targetId) {
        extracted = node;
      } else {
        const res = extractNode(node.children || [], targetId);
        if (res.extracted) extracted = res.extracted;
        remaining.push({ ...node, children: res.remaining });
      }
    }
    return { extracted, remaining };
  };

  const findNode = (nodes, id) => {
    for (const node of nodes) {
      if (String(node.id) === String(id)) return node;
      const child = findNode(node.children || [], id);
      if (child) return child;
    }
    return null;
  };

  const findItemLocation = (nodes, id) => {
    for (const node of nodes) {
      if ((node.items || []).some(item => String(item.id) === String(id))) {
        return node;
      }
      const child = findItemLocation(node.children || [], id);
      if (child) return child;
    }
    return null;
  };

  api.createLocation.mockImplementation(async (name, parentId = null) => {
    const newLoc = { id: nextId++, name, parentId, children: [], items: [] };
    inventory = insertNode(inventory, parentId, newLoc);
    return newLoc;
  });

  api.updateLocation.mockImplementation(async (id, updates) => {
    if ('parentId' in updates) {
      const { extracted, remaining } = extractNode(inventory, id);
      if (extracted) {
        const moved = { ...extracted, parentId: updates.parentId };
        inventory = insertNode(remaining, updates.parentId, moved);
      }
    }
    return { id, ...updates };
  });

  itemsApi.createItem.mockImplementation(async (name, locationId, options = {}) => {
    const item = {
      id: String(nextItemId++),
      name,
      locationId,
      description: options.description ?? null,
      quantity: options.quantity ?? 1,
      categoryId: null
    };
    const location = findNode(inventory, locationId);
    location.items = [...(location.items || []), item];
    return item;
  });

  itemsApi.updateItem.mockImplementation(async (id, updates) => {
    const oldLocation = findItemLocation(inventory, id);
    const item = oldLocation.items.find(existing => String(existing.id) === String(id));
    if (Object.hasOwn(updates, 'locationId')) {
      oldLocation.items = oldLocation.items.filter(
        existing => String(existing.id) !== String(id)
      );
      const newLocation = findNode(inventory, updates.locationId);
      newLocation.items = [...(newLocation.items || []), item];
      item.locationId = updates.locationId;
    }
    Object.assign(item, updates);
    return item;
  });

  itemsApi.deleteItem.mockImplementation(async id => {
    const location = findItemLocation(inventory, id);
    location.items = location.items.filter(item => String(item.id) !== String(id));
  });

  let rerenderFn;
  const refreshLocations = jest.fn(async () => {
    rerenderFn(
      <InventoryView
        inventory={inventory}
        setInventory={setInventory}
        refreshLocations={refreshLocations}
      />
    );
  });

  const { rerender } = render(
    <InventoryView
      inventory={inventory}
      setInventory={setInventory}
      refreshLocations={refreshLocations}
    />
  );
  rerenderFn = rerender;

  const addRootLocation = async name => {
    fireEvent.click(screen.getByRole('button', { name: 'Add Location' }));
    fireEvent.change(screen.getByPlaceholderText('Location name'), { target: { value: name } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByRole('button', { name })).toBeInTheDocument());
  };

  const addSublocation = async name => {
    fireEvent.click(screen.getByRole('button', { name: 'Add sublocation' }));
    fireEvent.change(screen.getByPlaceholderText('Sublocation name'), { target: { value: name } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getAllByRole('button', { name }).length).toBeGreaterThan(0));
  };

  await addRootLocation('Room 1');
  fireEvent.click(screen.getByRole('button', { name: 'Room 1' }));
  await addSublocation('Shelf 1');
  fireEvent.click(screen.getAllByRole('button', { name: 'Shelf 1' })[0]);
  await addSublocation('Drawer 1');
  fireEvent.click(screen.getAllByRole('button', { name: 'Drawer 1' })[0]);

  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
  fireEvent.change(screen.getByPlaceholderText('Item name'), { target: { value: 'Watch' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await refreshLocations();

  await addRootLocation('Garage');
  fireEvent.click(screen.getAllByRole('button', { name: 'Shelf 1' })[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Move location' }));
  fireEvent.change(screen.getByLabelText('Move location destination'), {
    target: { value: String(inventory.find(location => location.name === 'Garage').id) }
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => {
    const garage = inventory.find(location => location.name === 'Garage');
    expect(garage?.children.some(child => child.name === 'Shelf 1')).toBe(true);
  });

  expect(screen.getAllByRole('button', { name: 'Garage' }).length).toBeGreaterThan(0);
  expect(screen.getAllByRole('button', { name: 'Shelf 1' }).length).toBeGreaterThan(0);
  fireEvent.click(screen.getAllByRole('button', { name: 'Drawer 1' })[0]);
  await refreshLocations();

  expectItemQuantity('Watch', 1);
  expect(screen.getAllByRole('button', { name: 'Drawer 1' })).toHaveLength(2);

  const room = inventory.find(location => location.name === 'Room 1');
  const garage = inventory.find(location => location.name === 'Garage');
  expect(room.children).toEqual([]);
  expect(garage.children[0].name).toBe('Shelf 1');
  expect(garage.children[0].children[0].items[0].name).toBe('Watch');

  fireEvent.click(screen.getByRole('button', { name: 'Move', exact: true }));
  fireEvent.change(screen.getByLabelText('Move Watch to location'), {
    target: { value: String(room.id) }
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => {
    expect(itemsApi.updateItem).toHaveBeenCalledWith(1000, { locationId: Number(room.id) });
  });

  fireEvent.click(screen.getAllByRole('button', { name: 'Room 1' })[0]);
  expectItemQuantity('Watch', 1);
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.change(screen.getByDisplayValue('Watch'), { target: { value: 'Wristwatch' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expectItemQuantity('Wristwatch', 1));
  expect(itemsApi.updateItem).toHaveBeenCalledWith(1000, { name: 'Wristwatch', quantity: 1, description: null });

  const confirmItemDeletion = jest.spyOn(window, 'confirm').mockReturnValue(true);

  fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[1]);
  expect(confirmItemDeletion).toHaveBeenCalledWith('Delete "Wristwatch"?');
  await waitFor(() => expect(itemsApi.deleteItem).toHaveBeenCalledWith(1000));
  expect(screen.queryByText('Wristwatch')).not.toBeInTheDocument();

  confirmItemDeletion.mockRestore();

  fireEvent.click(screen.getAllByRole('button', { name: 'Room 1' })[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Move location' }));
  fireEvent.change(screen.getByLabelText('Move location destination'), {
    target: { value: String(garage.id) }
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => {
    expect(inventory.find(location => location.name === 'Room 1')).toBeUndefined();
  });

  expect(inventory.find(location => location.name === 'Garage').children.map(location => location.name))
    .toEqual(['Shelf 1', 'Room 1']);
});

test('displays all items alphabetically and opens an item location when selected', () => {
  const inventory = [
    {
      id: 'room',
      name: 'Room 1',
      children: [
        {
          id: 'shelf',
          name: 'Shelf 1',
          items: [{ id: 'watch', name: 'Watch' }, { id: 'book', name: 'book' }]
        }
      ]
    },
    {
      id: 'garage',
      name: 'Garage',
      items: [{ id: 'hammer', name: 'Hammer' }]
    }
  ];

  render(<InventoryView inventory={inventory} setInventory={() => { }} refreshLocations={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Display all items' }));

  const itemsList = screen.getByRole('region', { name: 'All items' });
  const listedItems = Array.from(itemsList.querySelectorAll('ol > li'));
  expect(listedItems.map(item => item.querySelector('button').textContent))
    .toEqual(['book', 'Hammer', 'Watch']);
  expect(listedItems.map(item => item.querySelector('.inventory-item-quantity').textContent))
    .toEqual(['×1', '×1', '×1']);
  expect(listedItems[2]).toHaveTextContent('Room 1 > Shelf 1');

  fireEvent.change(screen.getByLabelText('Filter items by location'), {
    target: { value: 'room' }
  });
  expect(screen.getByRole('button', { name: 'Watch' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'book' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Hammer' })).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Filter items by location'), {
    target: { value: 'garage' }
  });
  const filteredItems = screen.getAllByRole('button', { name: 'Hammer' });
  expect(filteredItems).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Watch' })).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Filter items by location'), {
    target: { value: '' }
  });
  fireEvent.click(screen.getByRole('button', { name: 'Watch' }));
  expect(screen.getByRole('heading', { name: 'Shelf 1' })).toBeInTheDocument();
  expectItemQuantity('Watch', 1);
});

test('displays full storage paths in the item move destination dropdown', () => {
  const inventory = [
    {
      id: 'room',
      name: 'Room',
      items: [{ id: 'watch', name: 'Watch' }],
      children: [
        {
          id: 'room-drawer',
          name: 'Drawer'
        }
      ]
    },
    {
      id: 'garage',
      name: 'Garage',
      children: [
        {
          id: 'cabinet',
          name: 'Cabinet',
          children: [
            {
              id: 'garage-drawer',
              name: 'Drawer'
            }
          ]
        }
      ]
    }
  ];

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Room' }));
  fireEvent.click(screen.getByRole('button', { name: 'Move', exact: true }));

  const dropdown = screen.getByLabelText('Move Watch to location');
  const options = Array.from(dropdown.options);

  expect(options.map(option => option.textContent)).toEqual([
    'Select location...',
    'Room > Drawer',
    'Garage',
    'Garage > Cabinet',
    'Garage > Cabinet > Drawer'
  ]);

  expect(options.map(option => option.value)).toEqual([
    '',
    'room-drawer',
    'garage',
    'cabinet',
    'garage-drawer'
  ]);
});

test('does not delete an item when deletion is cancelled', () => {
  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [{ id: '1000', name: 'Watch' }],
      children: []
    }
  ];

  const refreshLocations = jest.fn();
  const confirmItemDeletion = jest.spyOn(window, 'confirm').mockReturnValue(false);

  itemsApi.deleteItem.mockClear();

  try {
    render(
      <InventoryView
        inventory={inventory}
        refreshLocations={refreshLocations}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Room' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[1]);

    expect(confirmItemDeletion).toHaveBeenCalledWith('Delete "Watch"?');
    expect(itemsApi.deleteItem).not.toHaveBeenCalled();
    expect(refreshLocations).not.toHaveBeenCalled();
    expectItemQuantity('Watch', 1);
  } finally {
    confirmItemDeletion.mockRestore();
  }
});

test('creates an item with the specified quantity and resets the quantity after saving', async () => {
  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [],
      children: []
    }
  ];

  const refreshLocations = jest.fn().mockResolvedValue(undefined);

  itemsApi.createItem.mockReset();
  itemsApi.createItem.mockResolvedValue({ id: 1000 });

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={refreshLocations}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Room' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));

  expect(screen.getByLabelText('Quantity')).toHaveValue(1);

  fireEvent.change(screen.getByPlaceholderText('Item name'), {
    target: { value: 'Batteries' }
  });

  fireEvent.change(screen.getByLabelText('Quantity'), {
    target: { value: '5' }
  });

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => {
    expect(itemsApi.createItem).toHaveBeenCalledWith('Batteries', 1, {
      quantity: 5,
      description: null
    });
    expect(screen.queryByLabelText('Quantity')).not.toBeInTheDocument();
  });

  expect(refreshLocations).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));

  expect(screen.getByLabelText('Quantity')).toHaveValue(1);
  expect(screen.getByPlaceholderText('Item name')).toHaveValue('');
});

test.each(['0', '-1', '1.5', '', '9007199254740992'])(
  'rejects invalid item quantity "%s"',
  quantity => {
    const inventory = [
      {
        id: '1',
        name: 'Room',
        items: [],
        children: []
      }
    ];

    const refreshLocations = jest.fn();

    itemsApi.createItem.mockClear();

    render(
      <InventoryView
        inventory={inventory}
        refreshLocations={refreshLocations}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Room' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }));

    fireEvent.change(screen.getByPlaceholderText('Item name'), {
      target: { value: 'Batteries' }
    });

    fireEvent.change(screen.getByLabelText('Quantity'), {
      target: { value: quantity }
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Quantity must be a positive integer')).toBeInTheDocument();
    expect(itemsApi.createItem).not.toHaveBeenCalled();
    expect(refreshLocations).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Quantity')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Item name')).toHaveValue('Batteries');
  }
);

test('resets item creation fields and errors when creation is cancelled', () => {
  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [],
      children: []
    }
  ];

  const refreshLocations = jest.fn();

  itemsApi.createItem.mockClear();

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={refreshLocations}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Room' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));

  fireEvent.change(screen.getByPlaceholderText('Item name'), {
    target: { value: 'Batteries' }
  });

  fireEvent.change(screen.getByLabelText('Quantity'), {
    target: { value: '0' }
  });

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(screen.getByText('Quantity must be a positive integer')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(screen.queryByLabelText('Quantity')).not.toBeInTheDocument();
  expect(screen.queryByPlaceholderText('Item name')).not.toBeInTheDocument();
  expect(screen.queryByText('Quantity must be a positive integer')).not.toBeInTheDocument();
  expect(itemsApi.createItem).not.toHaveBeenCalled();
  expect(refreshLocations).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));

  expect(screen.getByLabelText('Quantity')).toHaveValue(1);
  expect(screen.getByPlaceholderText('Item name')).toHaveValue('');
});

test('edits an item quantity and closes the editing form after saving', async () => {
  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [
        {
          id: '1000',
          name: 'Batteries',
          quantity: 3
        }
      ],
      children: []
    }
  ];

  const refreshLocations = jest.fn().mockResolvedValue(undefined);

  itemsApi.updateItem.mockReset();
  itemsApi.updateItem.mockResolvedValue({ id: 1000 });

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={refreshLocations}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Room' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

  expect(screen.getByLabelText('Item name')).toHaveValue('Batteries');
  expect(screen.getByLabelText('Quantity')).toHaveValue(3);

  fireEvent.change(screen.getByLabelText('Quantity'), {
    target: { value: '8' }
  });

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => {
    expect(itemsApi.updateItem).toHaveBeenCalledWith(1000, {
      name: 'Batteries',
      quantity: 8,
      description: null
    });
    expect(screen.queryByLabelText('Quantity')).not.toBeInTheDocument();
  });

  expect(itemsApi.updateItem).toHaveBeenCalledTimes(1);
  expect(refreshLocations).toHaveBeenCalledTimes(1);
  expectItemQuantity('Batteries', 3);
});

test.each(['0', '-1', '1.5', '', '9007199254740992'])(
  'rejects invalid edited item quantity "%s"',
  quantity => {
    const inventory = [
      {
        id: '1',
        name: 'Room',
        items: [
          {
            id: '1000',
            name: 'Batteries',
            quantity: 3
          }
        ],
        children: []
      }
    ];

    const refreshLocations = jest.fn();

    itemsApi.updateItem.mockClear();

    render(
      <InventoryView
        inventory={inventory}
        refreshLocations={refreshLocations}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Room' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    fireEvent.change(screen.getByLabelText('Quantity'), {
      target: { value: quantity }
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Quantity must be a positive integer')).toBeInTheDocument();
    expect(itemsApi.updateItem).not.toHaveBeenCalled();
    expect(refreshLocations).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Quantity')).toBeInTheDocument();
    expect(screen.getByLabelText('Item name')).toHaveValue('Batteries');
  }
);

test('discards unsaved item changes and clears errors when editing is cancelled', () => {
  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [
        {
          id: '1000',
          name: 'Batteries',
          quantity: 3
        }
      ],
      children: []
    }
  ];

  const refreshLocations = jest.fn();

  itemsApi.updateItem.mockClear();

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={refreshLocations}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Room' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

  fireEvent.change(screen.getByLabelText('Item name'), {
    target: { value: 'Rechargeable Batteries' }
  });

  fireEvent.change(screen.getByLabelText('Quantity'), {
    target: { value: '0' }
  });

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(screen.getByText('Quantity must be a positive integer')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(screen.queryByLabelText('Item name')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Quantity')).not.toBeInTheDocument();
  expect(screen.queryByText('Quantity must be a positive integer')).not.toBeInTheDocument();
  expectItemQuantity('Batteries', 3);
  expect(itemsApi.updateItem).not.toHaveBeenCalled();
  expect(refreshLocations).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

  expect(screen.getByLabelText('Item name')).toHaveValue('Batteries');
  expect(screen.getByLabelText('Quantity')).toHaveValue(3);
});

test('displays item quantities in the selected location', () => {
  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [
        { id: '1000', name: 'Hammer', quantity: 1 },
        { id: '1001', name: 'Batteries', quantity: 5 }
      ],
      children: []
    }
  ];

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Room' }));

  expectItemQuantity('Hammer', 1);
  expectItemQuantity('Batteries', 5);
});

test('displays item quantities in the all-items view', () => {
  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [
        { id: '1000', name: 'Hammer', quantity: 1 },
        { id: '1001', name: 'Batteries', quantity: 5 }
      ],
      children: []
    }
  ];

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Display all items' }));

  expectItemQuantity('Hammer', 1);
  expectItemQuantity('Batteries', 5);
});

test('creates an item with a trimmed multiline description and resets the description after saving', async () => {
  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [],
      children: []
    }
  ];

  const refreshLocations = jest.fn().mockResolvedValue(undefined);

  itemsApi.createItem.mockReset();
  itemsApi.createItem.mockResolvedValue({ id: 1000 });

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={refreshLocations}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Room' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));

  expect(screen.getByLabelText('Description (optional)')).toHaveValue('');

  fireEvent.change(screen.getByPlaceholderText('Item name'), {
    target: { value: 'Batteries' }
  });
  fireEvent.change(screen.getByLabelText('Description (optional)'), {
    target: { value: '  Rechargeable AA batteries\nStored in a plastic case  ' }
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => {
    expect(itemsApi.createItem).toHaveBeenCalledWith('Batteries', 1, {
      quantity: 1,
      description: 'Rechargeable AA batteries\nStored in a plastic case'
    });
    expect(screen.queryByLabelText('Description (optional)')).not.toBeInTheDocument();
  });

  expect(itemsApi.createItem).toHaveBeenCalledTimes(1);
  expect(refreshLocations).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));

  expect(screen.getByLabelText('Description (optional)')).toHaveValue('');
});

test.each(['', '   ', ' \n\t '])(
  'creates an item with a null description when the description is "%s"',
  async description => {
    const inventory = [
      {
        id: '1',
        name: 'Room',
        items: [],
        children: []
      }
    ];

    const refreshLocations = jest.fn().mockResolvedValue(undefined);

    itemsApi.createItem.mockReset();
    itemsApi.createItem.mockResolvedValue({ id: 1000 });

    render(
      <InventoryView
        inventory={inventory}
        refreshLocations={refreshLocations}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Room' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
    fireEvent.change(screen.getByPlaceholderText('Item name'), {
      target: { value: 'Batteries' }
    });
    fireEvent.change(screen.getByLabelText('Description (optional)'), {
      target: { value: description }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(itemsApi.createItem).toHaveBeenCalledWith('Batteries', 1, {
        quantity: 1,
        description: null
      });
      expect(screen.queryByLabelText('Description (optional)')).not.toBeInTheDocument();
    });

    expect(itemsApi.createItem).toHaveBeenCalledTimes(1);
    expect(refreshLocations).toHaveBeenCalledTimes(1);
  }
);

test('discards an unsaved description when item creation is cancelled', () => {
  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [],
      children: []
    }
  ];

  const refreshLocations = jest.fn();

  itemsApi.createItem.mockClear();

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={refreshLocations}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Room' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
  fireEvent.change(screen.getByPlaceholderText('Item name'), {
    target: { value: 'Batteries' }
  });
  fireEvent.change(screen.getByLabelText('Description (optional)'), {
    target: { value: 'Unsaved description' }
  });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(screen.queryByLabelText('Description (optional)')).not.toBeInTheDocument();
  expect(itemsApi.createItem).not.toHaveBeenCalled();
  expect(refreshLocations).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));

  expect(screen.getByLabelText('Description (optional)')).toHaveValue('');
  expect(screen.getByPlaceholderText('Item name')).toHaveValue('');
  expect(screen.getByLabelText('Quantity')).toHaveValue(1);
});

test('prefills and updates an existing item description', async () => {
  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [
        {
          id: '1000',
          name: 'Batteries',
          quantity: 3,
          description: 'Original description'
        }
      ],
      children: []
    }
  ];

  const refreshLocations = jest.fn().mockResolvedValue(undefined);

  itemsApi.updateItem.mockReset();
  itemsApi.updateItem.mockResolvedValue({ id: 1000 });

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={refreshLocations}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Room' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

  expect(screen.getByLabelText('Item name')).toHaveValue('Batteries');
  expect(screen.getByLabelText('Quantity')).toHaveValue(3);
  expect(screen.getByLabelText('Description (optional)')).toHaveValue('Original description');

  fireEvent.change(screen.getByLabelText('Description (optional)'), {
    target: { value: '  Rechargeable AA batteries\nStored in a plastic case  ' }
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => {
    expect(itemsApi.updateItem).toHaveBeenCalledWith(1000, {
      name: 'Batteries',
      quantity: 3,
      description: 'Rechargeable AA batteries\nStored in a plastic case'
    });
    expect(screen.queryByLabelText('Description (optional)')).not.toBeInTheDocument();
  });

  expect(itemsApi.updateItem).toHaveBeenCalledTimes(1);
  expect(refreshLocations).toHaveBeenCalledTimes(1);
});

test('adds a description to an item that has no existing description', async () => {
  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [
        {
          id: '1000',
          name: 'Batteries',
          quantity: 3,
          description: null
        }
      ],
      children: []
    }
  ];

  const refreshLocations = jest.fn().mockResolvedValue(undefined);

  itemsApi.updateItem.mockReset();
  itemsApi.updateItem.mockResolvedValue({ id: 1000 });

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={refreshLocations}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Room' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

  expect(screen.getByLabelText('Description (optional)')).toHaveValue('');

  fireEvent.change(screen.getByLabelText('Description (optional)'), {
    target: { value: 'Rechargeable batteries' }
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => {
    expect(itemsApi.updateItem).toHaveBeenCalledWith(1000, {
      name: 'Batteries',
      quantity: 3,
      description: 'Rechargeable batteries'
    });
    expect(screen.queryByLabelText('Description (optional)')).not.toBeInTheDocument();
  });

  expect(itemsApi.updateItem).toHaveBeenCalledTimes(1);
  expect(refreshLocations).toHaveBeenCalledTimes(1);
});

test.each(['', '   ', ' \n\t '])(
  'removes an existing item description when the edited description is "%s"',
  async description => {
    const inventory = [
      {
        id: '1',
        name: 'Room',
        items: [
          {
            id: '1000',
            name: 'Batteries',
            quantity: 3,
            description: 'Original description'
          }
        ],
        children: []
      }
    ];

    const refreshLocations = jest.fn().mockResolvedValue(undefined);

    itemsApi.updateItem.mockReset();
    itemsApi.updateItem.mockResolvedValue({ id: 1000 });

    render(
      <InventoryView
        inventory={inventory}
        refreshLocations={refreshLocations}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Room' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Description (optional)'), {
      target: { value: description }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(itemsApi.updateItem).toHaveBeenCalledWith(1000, {
        name: 'Batteries',
        quantity: 3,
        description: null
      });
      expect(screen.queryByLabelText('Description (optional)')).not.toBeInTheDocument();
    });

    expect(itemsApi.updateItem).toHaveBeenCalledTimes(1);
    expect(refreshLocations).toHaveBeenCalledTimes(1);
  }
);

test('discards unsaved description changes when item editing is cancelled', () => {
  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [
        {
          id: '1000',
          name: 'Batteries',
          quantity: 3,
          description: 'Original description'
        }
      ],
      children: []
    }
  ];

  const refreshLocations = jest.fn();

  itemsApi.updateItem.mockClear();

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={refreshLocations}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Room' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.change(screen.getByLabelText('Description (optional)'), {
    target: { value: 'Unsaved description' }
  });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(screen.queryByLabelText('Description (optional)')).not.toBeInTheDocument();
  expect(itemsApi.updateItem).not.toHaveBeenCalled();
  expect(refreshLocations).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

  expect(screen.getByLabelText('Description (optional)')).toHaveValue('Original description');
  expect(screen.getByLabelText('Item name')).toHaveValue('Batteries');
  expect(screen.getByLabelText('Quantity')).toHaveValue(3);
});

test('displays non-empty item descriptions in the selected location', () => {
  const description = 'Rechargeable batteries\nStored in a plastic case';

  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [
        {
          id: '1000',
          name: 'Batteries',
          quantity: 5,
          description
        },
        {
          id: '1001',
          name: 'Hammer',
          quantity: 1,
          description: null
        },
        {
          id: '1002',
          name: 'Screwdriver',
          quantity: 1,
          description: ''
        },
        {
          id: '1003',
          name: 'Flashlight',
          quantity: 2,
          description: '   '
        }
      ],
      children: []
    }
  ];

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Room' }));

  const descriptionElement = screen.getByText(description, {
    normalizer: text => text
  });

  expect(descriptionElement).toBeInTheDocument();
  expect(descriptionElement.textContent).toBe(description);
  expect(descriptionElement).toHaveClass('inventory-item-description');

  const batteriesCard = expectItemQuantity('Batteries', 5);
  const hammerCard = expectItemQuantity('Hammer', 1);
  const screwdriverCard = expectItemQuantity('Screwdriver', 1);
  const flashlightCard = expectItemQuantity('Flashlight', 2);

  expect(batteriesCard).toContainElement(descriptionElement);
  expect(hammerCard.querySelector('.inventory-item-description')).toBeNull();
  expect(screwdriverCard.querySelector('.inventory-item-description')).toBeNull();
  expect(flashlightCard.querySelector('.inventory-item-description')).toBeNull();

  const descriptionElements = document.querySelectorAll('.inventory-item-description');

  expect(descriptionElements).toHaveLength(1);
});

test('displays non-empty item descriptions in the all-items view', () => {
  const description = 'Rechargeable batteries\nStored in a plastic case';

  const inventory = [
    {
      id: '1',
      name: 'Room',
      items: [
        {
          id: '1000',
          name: 'Batteries',
          quantity: 5,
          description
        },
        {
          id: '1001',
          name: 'Hammer',
          quantity: 1,
          description: null
        },
        {
          id: '1002',
          name: 'Screwdriver',
          quantity: 1,
          description: ''
        },
        {
          id: '1003',
          name: 'Flashlight',
          quantity: 2,
          description: '   '
        }
      ],
      children: []
    }
  ];

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Display all items' }));

  const descriptionElement = screen.getByText(description, {
    normalizer: text => text
  });

  expect(descriptionElement).toBeInTheDocument();
  expect(descriptionElement.textContent).toBe(description);
  expect(descriptionElement).toHaveClass('inventory-item-description');

  const batteriesCard = expectItemQuantity('Batteries', 5);
  const hammerCard = expectItemQuantity('Hammer', 1);
  const screwdriverCard = expectItemQuantity('Screwdriver', 1);
  const flashlightCard = expectItemQuantity('Flashlight', 2);

  expect(batteriesCard).toContainElement(descriptionElement);
  expect(hammerCard.querySelector('.inventory-item-description')).toBeNull();
  expect(screwdriverCard.querySelector('.inventory-item-description')).toBeNull();
  expect(flashlightCard.querySelector('.inventory-item-description')).toBeNull();

  const descriptionElements = document.querySelectorAll('.inventory-item-description');

  expect(descriptionElements).toHaveLength(1);
});

test('highlights a selected search result and clears the highlight during sidebar navigation', async () => {
  const inventory = [
    {
      id: '1',
      name: 'Garage',
      items: [],
      children: [
        {
          id: '2',
          name: 'Cabinet',
          items: [
            { id: '1000', name: 'Hammer', quantity: 1 },
            { id: '1001', name: 'Batteries', quantity: 5 }
          ],
          children: []
        }
      ]
    }
  ];

  itemsApi.searchItems.mockReset();
  itemsApi.searchItems.mockResolvedValue([
    { id: '1000', name: 'Hammer', quantity: 1, locationId: 2 }
  ]);

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={jest.fn()}
    />
  );

  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'Hammer' }
  });

  const searchResults = await screen.findByRole('list', {
    name: 'Search results'
  });

  fireEvent.click(await within(searchResults).findByText('Hammer'));

  expect(screen.getByRole('heading', { name: 'Cabinet' })).toBeInTheDocument();

  const hammerCard = document.querySelector('.inventory-item-card-highlighted');

  expect(hammerCard).toBeInTheDocument();
  expect(within(hammerCard).getByText('Hammer')).toBeInTheDocument();
  expect(expectItemQuantity('Batteries', 5)).not.toHaveClass('inventory-item-card-highlighted');

  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '' }
  });

  const sidebar = document.querySelector('.inventory-sidebar');

  expect(sidebar).toBeInTheDocument();

  fireEvent.click(within(sidebar).getByRole('button', { name: 'Garage' }));

  expect(screen.getByRole('heading', { name: 'Garage' })).toBeInTheDocument();

  fireEvent.click(within(sidebar).getByRole('button', { name: 'Cabinet' }));

  expect(screen.getByRole('heading', { name: 'Cabinet' })).toBeInTheDocument();

  expect(expectItemQuantity('Hammer', 1)).not.toHaveClass('inventory-item-card-highlighted');
  expect(document.querySelector('.inventory-item-card-highlighted')).toBeNull();
});

test('highlights an item selected from the all-items view and clears the highlight during location navigation', () => {
  const inventory = [
    {
      id: '1',
      name: 'Garage',
      items: [],
      children: [
        {
          id: '2',
          name: 'Cabinet',
          items: [
            { id: '1000', name: 'Hammer', quantity: 1 },
            { id: '1001', name: 'Batteries', quantity: 5 }
          ],
          children: []
        }
      ]
    }
  ];

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Display all items' }));
  fireEvent.click(screen.getByRole('button', { name: 'Hammer' }));

  expect(screen.getByRole('heading', { name: 'Cabinet' })).toBeInTheDocument();
  expect(expectItemQuantity('Hammer', 1)).toHaveClass('inventory-item-card-highlighted');
  expect(expectItemQuantity('Batteries', 5)).not.toHaveClass('inventory-item-card-highlighted');

  const garageBreadcrumb = Array.from(
    screen.getAllByRole('button', { name: 'Garage' })
  ).find(button => button.classList.contains('inventory-breadcrumb-button'));

  expect(garageBreadcrumb).toBeInTheDocument();

  fireEvent.click(garageBreadcrumb);

  expect(screen.getByRole('heading', { name: 'Garage' })).toBeInTheDocument();

  const cabinetButton = Array.from(
    screen.getAllByRole('button', { name: 'Cabinet' })
  ).find(button => button.classList.contains('inventory-sublocation-button'));

  expect(cabinetButton).toBeInTheDocument();

  fireEvent.click(cabinetButton);

  expect(screen.getByRole('heading', { name: 'Cabinet' })).toBeInTheDocument();
  expect(expectItemQuantity('Hammer', 1)).not.toHaveClass('inventory-item-card-highlighted');
  expect(document.querySelector('.inventory-item-card-highlighted')).toBeNull();
});

test('clears item highlighting when toggling between inventory views', () => {
  const inventory = [
    {
      id: '1',
      name: 'Garage',
      items: [
        { id: '1000', name: 'Hammer', quantity: 1 }
      ],
      children: []
    }
  ];

  render(
    <InventoryView
      inventory={inventory}
      refreshLocations={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Display all items' }));
  fireEvent.click(screen.getByRole('button', { name: 'Hammer' }));

  expect(expectItemQuantity('Hammer', 1)).toHaveClass('inventory-item-card-highlighted');

  fireEvent.click(screen.getByRole('button', { name: 'Display all items' }));

  expect(screen.getByRole('region', { name: 'All items' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Show locations' }));

  expect(screen.getByRole('heading', { name: 'Garage' })).toBeInTheDocument();
  expect(expectItemQuantity('Hammer', 1)).not.toHaveClass('inventory-item-card-highlighted');
  expect(document.querySelector('.inventory-item-card-highlighted')).toBeNull();
});
