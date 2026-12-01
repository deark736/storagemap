
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App';
import * as authApi from './api/auth';
import * as itemsApi from './api/items';
import * as locationsApi from './api/locations';
import { request } from './api/request';

jest.mock('./api/auth');
jest.mock('./api/items');
jest.mock('./api/locations');

const testUser = {
  id: 1,
  username: 'alice',
  email: 'alice@example.com'
};

beforeEach(() => {
  jest.resetAllMocks();

  authApi.getCurrentUser.mockRejectedValue(
    Object.assign(new Error('Authentication required'), {
      status: 401
    })
  );

  authApi.login.mockResolvedValue(testUser);
  authApi.logout.mockResolvedValue(undefined);
});

function mockInventoryRequests() {
  locationsApi.fetchLocations.mockResolvedValue([
    { id: 1, name: 'Room', parentId: null }
  ]);

  itemsApi.fetchItems.mockResolvedValue([
    { id: 2, name: 'Watch', locationId: 1 }
  ]);
}

function expectItemQuantity(name, quantity) {
  const itemCard = screen.getByText(name).closest('.inventory-item-card');

  expect(itemCard).toBeInTheDocument();
  expect(within(itemCard).getByText(`×${quantity}`)).toBeInTheDocument();
}

async function renderApp() {
  render(<App />);

  await screen.findByRole('heading', {
    name: 'Know where everything belongs.'
  });
}

async function logIn() {
  fireEvent.click(
    screen.getByRole('button', { name: 'Log In' })
  );

  fireEvent.change(
    screen.getByLabelText('Username or email'),
    { target: { value: 'alice' } }
  );

  fireEvent.change(
    screen.getByLabelText('Password', { exact: true }),
    { target: { value: 'test-password-123' } }
  );

  fireEvent.click(
    within(screen.getByRole('main')).getByRole('button', {
      name: 'Log In'
    })
  );
}

function signUp(confirmPassword = 'test-password-123') {
  fireEvent.click(
    screen.getByRole('button', { name: 'Get started' })
  );

  fireEvent.change(
    screen.getByLabelText('Username', { exact: true }),
    { target: { value: 'alice' } }
  );

  fireEvent.change(
    screen.getByLabelText('Email', { exact: true }),
    { target: { value: 'alice@example.com' } }
  );

  fireEvent.change(
    screen.getByLabelText('Password', { exact: true }),
    { target: { value: 'test-password-123' } }
  );

  fireEvent.change(
    screen.getByLabelText('Confirm password', { exact: true }),
    { target: { value: confirmPassword } }
  );

  fireEvent.click(
    within(screen.getByRole('main')).getByRole('button', {
      name: 'Sign Up'
    })
  );
}

function createDeferred() {
  let resolve;
  let reject;

  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}

test('renders the StorageMap application', async () => {
  await renderApp();

  expect(
    screen.getByRole('heading', {
      name: 'Know where everything belongs.'
    })
  ).toBeInTheDocument();

  expect(
    screen.getByRole('heading', { name: 'Record' })
  ).toBeInTheDocument();

  expect(
    screen.getByRole('heading', { name: 'Find' })
  ).toBeInTheDocument();

  expect(
    screen.getByRole('heading', { name: 'Organize' })
  ).toBeInTheDocument();

  expect(
    screen.getByRole('contentinfo')
  ).toBeInTheDocument();

  expect(
    screen.queryByRole('button', { name: 'Inventory' })
  ).not.toBeInTheDocument();

  expect(locationsApi.fetchLocations).not.toHaveBeenCalled();
  expect(itemsApi.fetchItems).not.toHaveBeenCalled();
});

test('loads locations and items when opening the inventory', async () => {
  mockInventoryRequests();

  await renderApp();
  await logIn();

  const roomButton = await screen.findByRole('button', {
    name: 'Room'
  });

  fireEvent.click(roomButton);

  expectItemQuantity('Watch', 1);
  expect(screen.getByText('Hello, alice')).toBeInTheDocument();

  expect(authApi.login).toHaveBeenCalledWith(
    'alice',
    'test-password-123'
  );

  expect(locationsApi.fetchLocations).toHaveBeenCalledTimes(1);
  expect(itemsApi.fetchItems).toHaveBeenCalledTimes(1);
});

test('opens the signup page when Get started is clicked', async () => {
  await renderApp();

  fireEvent.click(
    screen.getByRole('button', { name: 'Get started' })
  );

  expect(
    screen.getByRole('heading', { name: 'Sign Up' })
  ).toBeInTheDocument();
});

test('opens the Help page when How it works is clicked', async () => {
  await renderApp();

  fireEvent.click(
    screen.getByRole('button', { name: 'How it works' })
  );

  expect(
    screen.getByRole('heading', {
      name: 'How to use StorageMap'
    })
  ).toBeInTheDocument();
});

test('displays all three getting started steps on the Help page', async () => {
  await renderApp();

  fireEvent.click(
    screen.getByRole('button', { name: 'Help' })
  );

  expect(
    screen.getByRole('heading', {
      name: 'Create your account'
    })
  ).toBeInTheDocument();

  expect(
    screen.getByRole('heading', {
      name: 'Add locations and items'
    })
  ).toBeInTheDocument();

  expect(
    screen.getByRole('heading', {
      name: 'Search and find your items'
    })
  ).toBeInTheDocument();
});

test('opens the inventory from the homepage when logged in', async () => {
  mockInventoryRequests();

  await renderApp();
  await logIn();

  await screen.findByRole('button', { name: 'Room' });

  fireEvent.click(
    screen.getByRole('button', { name: 'Home', exact: true })
  );

  expect(
    screen.queryByRole('button', { name: 'Get started' })
  ).not.toBeInTheDocument();

  fireEvent.click(
    screen.getByRole('button', { name: 'Open inventory' })
  );

  await screen.findByRole('button', { name: 'Room' });

  await waitFor(() => {
    expect(locationsApi.fetchLocations).toHaveBeenCalledTimes(2);
    expect(itemsApi.fetchItems).toHaveBeenCalledTimes(2);
  });
});

test('returns to the homepage when the user logs out', async () => {
  mockInventoryRequests();

  await renderApp();
  await logIn();

  await screen.findByRole('button', { name: 'Room' });

  fireEvent.click(
    screen.getByRole('button', { name: 'Log Out' })
  );

  expect(
    await screen.findByRole('heading', {
      name: 'Know where everything belongs.'
    })
  ).toBeInTheDocument();

  expect(
    screen.getByRole('button', { name: 'Log In' })
  ).toBeInTheDocument();

  expect(
    screen.queryByRole('button', { name: 'Inventory' })
  ).not.toBeInTheDocument();

  expect(
    screen.queryByRole('button', { name: 'Room' })
  ).not.toBeInTheDocument();

  expect(
    screen.queryByText('Hello, alice')
  ).not.toBeInTheDocument();

  expect(authApi.logout).toHaveBeenCalledTimes(1);
});

test('toggles the mobile navigation menu', async () => {
  await renderApp();

  const menuButton = screen.getByRole('button', {
    name: 'Open menu'
  });

  expect(menuButton).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(menuButton);

  expect(menuButton).toHaveAttribute('aria-expanded', 'true');
  expect(menuButton).toHaveAccessibleName('Close menu');

  fireEvent.click(menuButton);

  expect(menuButton).toHaveAttribute('aria-expanded', 'false');
  expect(menuButton).toHaveAccessibleName('Open menu');
});

test('marks the current navigation page as active', async () => {
  await renderApp();

  const homeButton = screen.getByRole('button', {
    name: 'Home',
    exact: true
  });

  const helpButton = screen.getByRole('button', {
    name: 'Help'
  });

  expect(homeButton).toHaveAttribute('aria-current', 'page');

  fireEvent.click(helpButton);

  expect(helpButton).toHaveAttribute('aria-current', 'page');
  expect(homeButton).not.toHaveAttribute('aria-current');
});

test('restores an existing authenticated session', async () => {
  authApi.getCurrentUser.mockResolvedValue(testUser);

  await renderApp();

  expect(screen.getByText('Hello, alice')).toBeInTheDocument();

  expect(
    screen.getByRole('button', { name: 'Inventory' })
  ).toBeInTheDocument();

  expect(
    screen.getByRole('button', { name: 'Log Out' })
  ).toBeInTheDocument();

  expect(
    screen.queryByRole('button', { name: 'Log In' })
  ).not.toBeInTheDocument();

  expect(authApi.login).not.toHaveBeenCalled();
  expect(locationsApi.fetchLocations).not.toHaveBeenCalled();
  expect(itemsApi.fetchItems).not.toHaveBeenCalled();
});

test('displays a session verification error when restoration fails', async () => {
  authApi.getCurrentUser.mockRejectedValue(
    new Error('Network failure')
  );

  await renderApp();

  expect(screen.getByRole('alert')).toHaveTextContent(
    'Could not verify your session. Please try logging in again.'
  );

  expect(
    screen.getByRole('button', { name: 'Log In' })
  ).toBeInTheDocument();

  expect(
    screen.queryByRole('button', { name: 'Inventory' })
  ).not.toBeInTheDocument();

  expect(locationsApi.fetchLocations).not.toHaveBeenCalled();
  expect(itemsApi.fetchItems).not.toHaveBeenCalled();
});

test('displays an error when login credentials are invalid', async () => {
  authApi.login.mockRejectedValue(
    Object.assign(new Error('Invalid credentials'), {
      status: 401
    })
  );

  await renderApp();
  await logIn();

  expect(
    await screen.findByRole('alert')
  ).toHaveTextContent('Invalid credentials');

  expect(
    screen.getByRole('heading', { name: 'Log In' })
  ).toBeInTheDocument();

  expect(
    screen.queryByRole('button', { name: 'Inventory' })
  ).not.toBeInTheDocument();

  expect(locationsApi.fetchLocations).not.toHaveBeenCalled();
  expect(itemsApi.fetchItems).not.toHaveBeenCalled();
});

test('displays an error when the login request fails', async () => {
  authApi.login.mockRejectedValue(
    new Error('Could not reach the server')
  );

  await renderApp();
  await logIn();

  expect(
    await screen.findByRole('alert')
  ).toHaveTextContent('Could not reach the server');

  expect(
    within(screen.getByRole('main')).getByRole('button', {
      name: 'Log In'
    })
  ).toBeEnabled();

  expect(
    screen.queryByRole('button', { name: 'Inventory' })
  ).not.toBeInTheDocument();
});

test('allows the user to retry after a failed login', async () => {
  mockInventoryRequests();

  authApi.login.mockRejectedValueOnce(
    Object.assign(new Error('Invalid credentials'), {
      status: 401
    })
  );

  await renderApp();
  await logIn();

  expect(
    await screen.findByRole('alert')
  ).toHaveTextContent('Invalid credentials');

  fireEvent.change(
    screen.getByLabelText('Password', { exact: true }),
    { target: { value: 'correct-password-123' } }
  );

  fireEvent.click(
    within(screen.getByRole('main')).getByRole('button', {
      name: 'Log In'
    })
  );

  expect(
    await screen.findByRole('button', { name: 'Room' })
  ).toBeInTheDocument();

  expect(screen.getByText('Hello, alice')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();

  expect(authApi.login).toHaveBeenCalledTimes(2);

  expect(authApi.login).toHaveBeenLastCalledWith(
    'alice',
    'correct-password-123'
  );
});

test('registers a new account and automatically logs in', async () => {
  mockInventoryRequests();

  authApi.register.mockResolvedValue(testUser);

  await renderApp();
  signUp();

  expect(
    await screen.findByRole('button', { name: 'Room' })
  ).toBeInTheDocument();

  expect(screen.getByText('Hello, alice')).toBeInTheDocument();

  expect(authApi.register).toHaveBeenCalledTimes(1);

  expect(authApi.register).toHaveBeenCalledWith(
    'alice',
    'alice@example.com',
    'test-password-123'
  );

  expect(authApi.login).toHaveBeenCalledTimes(1);

  expect(authApi.login).toHaveBeenCalledWith(
    'alice',
    'test-password-123'
  );

  expect(locationsApi.fetchLocations).toHaveBeenCalledTimes(1);
  expect(itemsApi.fetchItems).toHaveBeenCalledTimes(1);
});

test('prevents registration when passwords do not match', async () => {
  await renderApp();
  signUp('different-password-123');

  expect(screen.getByRole('alert')).toHaveTextContent(
    'Passwords do not match'
  );

  expect(
    screen.getByRole('heading', { name: 'Sign Up' })
  ).toBeInTheDocument();

  expect(authApi.register).not.toHaveBeenCalled();
  expect(authApi.login).not.toHaveBeenCalled();
  expect(locationsApi.fetchLocations).not.toHaveBeenCalled();
  expect(itemsApi.fetchItems).not.toHaveBeenCalled();
});

test('displays an error when the account already exists', async () => {
  authApi.register.mockRejectedValue(
    Object.assign(new Error('Username or email already exists'), {
      status: 409
    })
  );

  await renderApp();
  signUp();

  expect(
    await screen.findByRole('alert')
  ).toHaveTextContent('Username or email already exists');

  expect(
    screen.getByRole('heading', { name: 'Sign Up' })
  ).toBeInTheDocument();

  expect(
    within(screen.getByRole('main')).getByRole('button', {
      name: 'Sign Up'
    })
  ).toBeEnabled();

  expect(authApi.login).not.toHaveBeenCalled();
  expect(locationsApi.fetchLocations).not.toHaveBeenCalled();
  expect(itemsApi.fetchItems).not.toHaveBeenCalled();
});

test('displays an error when the registration request fails', async () => {
  authApi.register.mockRejectedValue(
    new Error('Could not reach the server')
  );

  await renderApp();
  signUp();

  expect(
    await screen.findByRole('alert')
  ).toHaveTextContent('Could not reach the server');

  expect(
    within(screen.getByRole('main')).getByRole('button', {
      name: 'Sign Up'
    })
  ).toBeEnabled();

  expect(authApi.login).not.toHaveBeenCalled();

  expect(
    screen.queryByRole('button', { name: 'Inventory' })
  ).not.toBeInTheDocument();
});

test('redirects to login when registration succeeds but automatic login fails', async () => {
  authApi.register.mockResolvedValue(testUser);

  authApi.login.mockRejectedValue(
    new Error('Could not reach the server')
  );

  await renderApp();
  signUp();

  expect(
    await screen.findByRole('heading', { name: 'Log In' })
  ).toBeInTheDocument();

  expect(screen.getByRole('status')).toHaveTextContent(
    'Your account has been created. Please log in.'
  );

  expect(authApi.register).toHaveBeenCalledTimes(1);
  expect(authApi.login).toHaveBeenCalledTimes(1);

  expect(
    screen.queryByRole('button', { name: 'Inventory' })
  ).not.toBeInTheDocument();

  expect(locationsApi.fetchLocations).not.toHaveBeenCalled();
  expect(itemsApi.fetchItems).not.toHaveBeenCalled();
});

test('retains the authenticated session when logout fails and the session remains valid', async () => {
  mockInventoryRequests();

  authApi.logout.mockRejectedValue(
    new Error('Could not reach the server')
  );

  authApi.getCurrentUser.mockResolvedValueOnce(testUser);

  await renderApp();

  fireEvent.click(
    screen.getByRole('button', { name: 'Inventory' })
  );

  await screen.findByRole('button', { name: 'Room' });

  authApi.getCurrentUser.mockResolvedValue(testUser);

  fireEvent.click(
    screen.getByRole('button', { name: 'Log Out' })
  );

  expect(
    await screen.findByRole('alert')
  ).toHaveTextContent('Could not log out. Please try again.');

  expect(
    await screen.findByRole('button', { name: 'Room' })
  ).toBeInTheDocument();

  expect(screen.getByText('Hello, alice')).toBeInTheDocument();

  expect(
    screen.getByRole('button', { name: 'Log Out' })
  ).toBeEnabled();

  expect(authApi.logout).toHaveBeenCalledTimes(1);
  expect(authApi.getCurrentUser).toHaveBeenCalledTimes(2);
});

test('clears the authenticated session when logout fails but the session is no longer valid', async () => {
  mockInventoryRequests();

  authApi.logout.mockRejectedValue(
    new Error('Could not reach the server')
  );

  await renderApp();
  await logIn();

  await screen.findByRole('button', { name: 'Room' });

  fireEvent.click(
    screen.getByRole('button', { name: 'Log Out' })
  );

  expect(
    await screen.findByRole('heading', { name: 'Log In' })
  ).toBeInTheDocument();

  expect(screen.getByRole('status')).toHaveTextContent(
    'You are no longer logged in.'
  );

  expect(
    screen.queryByRole('button', { name: 'Inventory' })
  ).not.toBeInTheDocument();

  expect(
    screen.queryByRole('button', { name: 'Room' })
  ).not.toBeInTheDocument();

  expect(
    screen.queryByText('Hello, alice')
  ).not.toBeInTheDocument();

  expect(authApi.logout).toHaveBeenCalledTimes(1);
  expect(authApi.getCurrentUser).toHaveBeenCalledTimes(2);
});

test('clears local authentication when logout and session verification both fail', async () => {
  mockInventoryRequests();

  authApi.logout.mockRejectedValue(
    new Error('Could not reach the server')
  );

  await renderApp();
  await logIn();

  await screen.findByRole('button', { name: 'Room' });

  authApi.getCurrentUser.mockRejectedValue(
    new Error('Network failure')
  );

  fireEvent.click(
    screen.getByRole('button', { name: 'Log Out' })
  );

  expect(
    await screen.findByRole('heading', { name: 'Log In' })
  ).toBeInTheDocument();

  expect(screen.getByRole('alert')).toHaveTextContent(
    'Could not confirm logout. Please log in again to verify your session.'
  );

  expect(
    screen.queryByRole('button', { name: 'Inventory' })
  ).not.toBeInTheDocument();

  expect(
    screen.queryByRole('button', { name: 'Room' })
  ).not.toBeInTheDocument();

  expect(
    screen.queryByText('Hello, alice')
  ).not.toBeInTheDocument();

  expect(authApi.logout).toHaveBeenCalledTimes(1);
  expect(authApi.getCurrentUser).toHaveBeenCalledTimes(2);
});

test('prevents navigation and inventory loading while checking the session', async () => {
  const pendingSession = createDeferred();

  authApi.getCurrentUser.mockReturnValue(
    pendingSession.promise
  );

  render(<App />);

  expect(screen.getByRole('status')).toHaveTextContent(
    'Checking your session...'
  );

  expect(
    screen.queryByRole('button', { name: 'Log In' })
  ).not.toBeInTheDocument();

  expect(
    screen.queryByRole('button', { name: 'Inventory' })
  ).not.toBeInTheDocument();

  expect(locationsApi.fetchLocations).not.toHaveBeenCalled();
  expect(itemsApi.fetchItems).not.toHaveBeenCalled();

  await act(async () => {
    pendingSession.resolve(testUser);
  });

  expect(screen.getByText('Hello, alice')).toBeInTheDocument();

  expect(
    screen.getByRole('button', { name: 'Inventory' })
  ).toBeEnabled();
});

test('disables navigation and prevents duplicate submissions while logging in', async () => {
  mockInventoryRequests();

  const pendingLogin = createDeferred();

  authApi.login.mockReturnValue(pendingLogin.promise);

  await renderApp();
  await logIn();

  const submitButton = within(screen.getByRole('main')).getByRole(
    'button',
    { name: 'Logging in...' }
  );

  expect(submitButton).toBeDisabled();
  expect(screen.getByLabelText('Username or email')).toBeDisabled();

  expect(
    screen.getByLabelText('Password', { exact: true })
  ).toBeDisabled();

  expect(
    screen.getByRole('button', { name: 'Home', exact: true })
  ).toBeDisabled();

  expect(
    screen.getByRole('button', { name: 'Help' })
  ).toBeDisabled();

  fireEvent.click(submitButton);

  expect(authApi.login).toHaveBeenCalledTimes(1);
  expect(locationsApi.fetchLocations).not.toHaveBeenCalled();
  expect(itemsApi.fetchItems).not.toHaveBeenCalled();

  await act(async () => {
    pendingLogin.resolve(testUser);
  });

  expect(
    await screen.findByRole('button', { name: 'Room' })
  ).toBeInTheDocument();
});

test('disables navigation and prevents duplicate submissions while registering', async () => {
  mockInventoryRequests();

  const pendingRegistration = createDeferred();

  authApi.register.mockReturnValue(
    pendingRegistration.promise
  );

  await renderApp();
  signUp();

  const submitButton = within(screen.getByRole('main')).getByRole(
    'button',
    { name: 'Creating account...' }
  );

  expect(submitButton).toBeDisabled();

  expect(
    screen.getByLabelText('Username', { exact: true })
  ).toBeDisabled();

  expect(
    screen.getByLabelText('Email', { exact: true })
  ).toBeDisabled();

  expect(
    screen.getByLabelText('Password', { exact: true })
  ).toBeDisabled();

  expect(
    screen.getByLabelText('Confirm password', { exact: true })
  ).toBeDisabled();

  expect(
    screen.getByRole('button', { name: 'Home', exact: true })
  ).toBeDisabled();

  fireEvent.click(submitButton);

  expect(authApi.register).toHaveBeenCalledTimes(1);
  expect(authApi.login).not.toHaveBeenCalled();
  expect(locationsApi.fetchLocations).not.toHaveBeenCalled();
  expect(itemsApi.fetchItems).not.toHaveBeenCalled();

  await act(async () => {
    pendingRegistration.resolve(testUser);
  });

  expect(
    await screen.findByRole('button', { name: 'Room' })
  ).toBeInTheDocument();

  expect(authApi.login).toHaveBeenCalledTimes(1);
});

test('hides inventory and disables navigation while logging out', async () => {
  mockInventoryRequests();

  const pendingLogout = createDeferred();

  authApi.logout.mockReturnValue(pendingLogout.promise);

  await renderApp();
  await logIn();

  await screen.findByRole('button', { name: 'Room' });

  fireEvent.click(
    screen.getByRole('button', { name: 'Log Out' })
  );

  expect(screen.getByRole('status')).toHaveTextContent(
    'Please wait...'
  );

  expect(
    screen.queryByRole('button', { name: 'Room' })
  ).not.toBeInTheDocument();

  expect(
    screen.getByRole('button', { name: 'Home', exact: true })
  ).toBeDisabled();

  expect(
    screen.getByRole('button', { name: 'Inventory' })
  ).toBeDisabled();

  const logoutButton = screen.getByRole('button', {
    name: 'Logging out...'
  });

  expect(logoutButton).toBeDisabled();

  fireEvent.click(logoutButton);

  expect(authApi.logout).toHaveBeenCalledTimes(1);

  await act(async () => {
    pendingLogout.resolve();
  });

  expect(
    screen.getByRole('heading', {
      name: 'Know where everything belongs.'
    })
  ).toBeInTheDocument();

  expect(
    screen.getByRole('button', { name: 'Log In' })
  ).toBeEnabled();

  expect(
    screen.queryByRole('button', { name: 'Inventory' })
  ).not.toBeInTheDocument();
});

test('discards a pending inventory response after logout', async () => {
  const pendingLocations = createDeferred();
  const pendingItems = createDeferred();

  locationsApi.fetchLocations.mockReturnValue(
    pendingLocations.promise
  );

  itemsApi.fetchItems.mockReturnValue(
    pendingItems.promise
  );

  await renderApp();
  await logIn();

  await waitFor(() => {
    expect(locationsApi.fetchLocations).toHaveBeenCalledTimes(1);
    expect(itemsApi.fetchItems).toHaveBeenCalledTimes(1);
  });

  fireEvent.click(
    screen.getByRole('button', { name: 'Log Out' })
  );

  await screen.findByRole('heading', {
    name: 'Know where everything belongs.'
  });

  await act(async () => {
    pendingLocations.resolve([
      { id: 1, name: 'Private Room', parentId: null }
    ]);

    pendingItems.resolve([
      { id: 2, name: 'Private Watch', locationId: 1 }
    ]);
  });

  expect(
    screen.queryByRole('button', { name: 'Private Room' })
  ).not.toBeInTheDocument();

  expect(
    screen.queryByText('Private Watch')
  ).not.toBeInTheDocument();

  expect(
    screen.queryByRole('button', { name: 'Inventory' })
  ).not.toBeInTheDocument();

  expect(
    screen.getByRole('button', { name: 'Log In' })
  ).toBeEnabled();
});

test('prevents a previous user inventory response from overwriting the current inventory', async () => {
  const pendingLocations = createDeferred();
  const pendingItems = createDeferred();

  const secondUser = {
    id: 2,
    username: 'bob',
    email: 'bob@example.com'
  };

  locationsApi.fetchLocations
    .mockReturnValueOnce(pendingLocations.promise)
    .mockResolvedValue([
      { id: 3, name: 'Bob Room', parentId: null }
    ]);

  itemsApi.fetchItems
    .mockReturnValueOnce(pendingItems.promise)
    .mockResolvedValue([
      { id: 4, name: 'Bob Watch', locationId: 3 }
    ]);

  await renderApp();
  await logIn();

  await waitFor(() => {
    expect(locationsApi.fetchLocations).toHaveBeenCalledTimes(1);
    expect(itemsApi.fetchItems).toHaveBeenCalledTimes(1);
  });

  fireEvent.click(
    screen.getByRole('button', { name: 'Log Out' })
  );

  await screen.findByRole('heading', {
    name: 'Know where everything belongs.'
  });

  authApi.login.mockResolvedValue(secondUser);

  fireEvent.click(
    screen.getByRole('button', { name: 'Log In' })
  );

  fireEvent.change(
    screen.getByLabelText('Username or email'),
    { target: { value: 'bob' } }
  );

  fireEvent.change(
    screen.getByLabelText('Password', { exact: true }),
    { target: { value: 'bob-password-123' } }
  );

  fireEvent.click(
    within(screen.getByRole('main')).getByRole('button', {
      name: 'Log In'
    })
  );

  const bobRoom = await screen.findByRole('button', {
    name: 'Bob Room'
  });

  fireEvent.click(bobRoom);

  expect(screen.getByText('Hello, bob')).toBeInTheDocument();
  expectItemQuantity('Bob Watch', 1);

  await act(async () => {
    pendingLocations.resolve([
      { id: 1, name: 'Alice Room', parentId: null }
    ]);

    pendingItems.resolve([
      { id: 2, name: 'Alice Watch', locationId: 1 }
    ]);
  });

  expect(
    screen.getByRole('button', {
      name: 'Bob Room',
      current: 'location'
    })
  ).toBeInTheDocument();

  expectItemQuantity('Bob Watch', 1);

  expect(
    screen.queryByRole('button', { name: 'Alice Room' })
  ).not.toBeInTheDocument();

  expect(
    screen.queryByText('Alice Watch')
  ).not.toBeInTheDocument();

  expect(screen.getByText('Hello, bob')).toBeInTheDocument();
});

test('ignores an outdated inventory error after a newer request succeeds', async () => {
  const pendingLocations = createDeferred();

  locationsApi.fetchLocations
    .mockReturnValueOnce(pendingLocations.promise)
    .mockResolvedValue([
      { id: 1, name: 'Room', parentId: null }
    ]);

  itemsApi.fetchItems.mockResolvedValue([
    { id: 2, name: 'Watch', locationId: 1 }
  ]);

  await renderApp();
  await logIn();

  await waitFor(() => {
    expect(locationsApi.fetchLocations).toHaveBeenCalledTimes(1);
  });

  fireEvent.click(
    screen.getByRole('button', { name: 'Home', exact: true })
  );

  fireEvent.click(
    screen.getByRole('button', { name: 'Open inventory' })
  );

  const roomButton = await screen.findByRole('button', {
    name: 'Room'
  });

  fireEvent.click(roomButton);

  expectItemQuantity('Watch', 1);

  await act(async () => {
    pendingLocations.reject(
      new Error('Outdated inventory request failed')
    );
  });

  expect(screen.queryByRole('alert')).not.toBeInTheDocument();

  expect(
    screen.getByRole('button', {
      name: 'Room',
      current: 'location'
    })
  ).toBeInTheDocument();

  expectItemQuantity('Watch', 1);
  expect(locationsApi.fetchLocations).toHaveBeenCalledTimes(2);
});

test('clears authentication and redirects to login when an inventory request returns 401', async () => {
  mockInventoryRequests();

  await renderApp();
  await logIn();

  const roomButton = await screen.findByRole('button', {
    name: 'Room'
  });

  fireEvent.click(roomButton);

  expectItemQuantity('Watch', 1);
  expect(screen.getByText('Hello, alice')).toBeInTheDocument();

  const originalFetch = global.fetch;

  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status: 401,
    json: async () => ({
      error: 'Authentication required'
    })
  });

  try {
    await act(async () => {
      await expect(
        request('/api/items')
      ).rejects.toMatchObject({
        message: 'Authentication required',
        status: 401
      });
    });

    expect(
      screen.getByRole('heading', { name: 'Log In' })
    ).toBeInTheDocument();

    expect(screen.getByRole('status')).toHaveTextContent(
      'Your session has expired. Please log in again.'
    );

    expect(
      screen.queryByRole('button', { name: 'Inventory' })
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole('button', { name: 'Room' })
    ).not.toBeInTheDocument();

    expect(
      screen.queryByText('Watch')
    ).not.toBeInTheDocument();

    expect(
      screen.queryByText('Hello, alice')
    ).not.toBeInTheDocument();

    expect(authApi.logout).not.toHaveBeenCalled();
  } finally {
    global.fetch = originalFetch;
  }
});
