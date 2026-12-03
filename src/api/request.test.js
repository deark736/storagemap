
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

test('includes the CSRF header in state-changing API requests', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 204
  });

  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    await request('/api/items', { method });

    expect(global.fetch).toHaveBeenLastCalledWith('/api/items', {
      method,
      headers: {
        'X-StorageMap-Request': '1'
      },
      credentials: 'same-origin'
    });
  }
});

test('does not add the CSRF header to safe API requests', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 204
  });

  for (const method of ['GET', 'HEAD', 'OPTIONS']) {
    await request('/api/items', { method });

    expect(global.fetch).toHaveBeenLastCalledWith('/api/items', {
      method,
      credentials: 'same-origin'
    });
  }
});

test('preserves existing headers when adding the CSRF header', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 204
  });

  const headers = {
    'Content-Type': 'application/json'
  };

  const body = JSON.stringify({ name: 'Flashlight' });

  await request('/api/items', {
    method: 'POST',
    headers,
    body
  });

  expect(global.fetch).toHaveBeenCalledWith('/api/items', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-StorageMap-Request': '1'
    },
    body,
    credentials: 'same-origin'
  });

  expect(headers).toEqual({
    'Content-Type': 'application/json'
  });
});

test('handles lowercase HTTP methods when adding the CSRF header', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 204
  });

  await request('/api/auth/logout', {
    method: 'post'
  });

  expect(global.fetch).toHaveBeenCalledWith('/api/auth/logout', {
    method: 'post',
    headers: {
      'X-StorageMap-Request': '1'
    },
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
