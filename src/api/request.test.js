
import {
  advanceSessionVersion,
  request,
  setUnauthorizedHandler
} from './request';

const originalFetch = global.fetch;

function unauthorizedResponse() {
  return {
    ok: false,
    status: 401,
    json: async () => ({
      error: 'Authentication required'
    })
  };
}

afterEach(() => {
  setUnauthorizedHandler(null);
  advanceSessionVersion();

  if (originalFetch) {
    global.fetch = originalFetch;
  } else {
    delete global.fetch;
  }
});

test('includes same-origin credentials in API requests', async () => {
  const data = [{ id: 1, name: 'Garage' }];

  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => data
  });

  await expect(request('/api/locations')).resolves.toEqual(data);

  expect(global.fetch).toHaveBeenCalledWith('/api/locations', {
    credentials: 'same-origin'
  });
});

test('handles unauthorized inventory requests', async () => {
  const handler = jest.fn();

  setUnauthorizedHandler(handler);

  global.fetch = jest.fn().mockResolvedValue(
    unauthorizedResponse()
  );

  await expect(request('/api/items')).rejects.toMatchObject({
    message: 'Authentication required',
    status: 401
  });

  expect(handler).toHaveBeenCalledTimes(1);
});

test('does not invalidate sessions for unauthorized authentication requests', async () => {
  const handler = jest.fn();

  setUnauthorizedHandler(handler);

  global.fetch = jest.fn().mockResolvedValue(
    unauthorizedResponse()
  );

  await expect(request('/api/auth/me')).rejects.toMatchObject({
    status: 401
  });

  await expect(request('/api/auth/login', {
    method: 'POST'
  })).rejects.toMatchObject({
    status: 401
  });

  expect(handler).not.toHaveBeenCalled();
});

test('ignores unauthorized responses from previous session versions', async () => {
  const handler = jest.fn();
  let resolveResponse;

  setUnauthorizedHandler(handler);

  global.fetch = jest.fn().mockImplementation(() => (
    new Promise(resolve => {
      resolveResponse = resolve;
    })
  ));

  const pendingRequest = request('/api/items');

  advanceSessionVersion();

  resolveResponse(unauthorizedResponse());

  await expect(pendingRequest).rejects.toMatchObject({
    status: 401
  });

  expect(handler).not.toHaveBeenCalled();
});

test('does not invalidate sessions for other HTTP errors', async () => {
  const handler = jest.fn();

  setUnauthorizedHandler(handler);

  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status: 500,
    json: async () => ({
      error: 'Internal server error'
    })
  });

  await expect(request('/api/items')).rejects.toMatchObject({
    message: 'Internal server error',
    status: 500
  });

  expect(handler).not.toHaveBeenCalled();
});

test('handles successful responses without a body', async () => {
  const json = jest.fn();

  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 204,
    json
  });

  await expect(request('/api/auth/logout', {
    method: 'POST'
  })).resolves.toBeUndefined();

  expect(json).not.toHaveBeenCalled();
});
