const { test, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = ':memory:';

const app = require('./server');
const db = require('./database');

after(() => {
  db.close();
});

async function withServer(run) {
  const server = app.listen(0);

  try {
    const base = `http://127.0.0.1:${server.address().port}`;

    const request = (path, options = {}) =>
      fetch(`${base}${path}`, options);

    await run(request);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('server allows safe API requests without the CSRF header', async () => {
  await withServer(async request => {
    const getResponse = await request('/api/health');

    assert.equal(getResponse.status, 200);
    assert.deepEqual(await getResponse.json(), {
      message: 'StorageMap API is running'
    });

    const headResponse = await request('/api/health', {
      method: 'HEAD'
    });

    assert.equal(headResponse.status, 200);

    const optionsResponse = await request('/api/health', {
      method: 'OPTIONS'
    });

    assert.notEqual(optionsResponse.status, 403);
  });
});

test('server rejects state-changing API requests without the CSRF header', async () => {
  await withServer(async request => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const response = await request('/api/items', {
        method
      });

      assert.equal(response.status, 403);
      assert.deepEqual(await response.json(), {
        error: 'Invalid or missing CSRF protection header'
      });
    }
  });
});

test('server rejects invalid CSRF header values', async () => {
  await withServer(async request => {
    for (const value of ['0', 'true', 'invalid', '']) {
      const response = await request('/api/auth/logout', {
        method: 'POST',
        headers: {
          'X-StorageMap-Request': value
        }
      });

      assert.equal(response.status, 403);
      assert.deepEqual(await response.json(), {
        error: 'Invalid or missing CSRF protection header'
      });
    }
  });
});

test('server accepts valid CSRF headers without bypassing authentication', async () => {
  await withServer(async request => {
    const response = await request('/api/items', {
      method: 'POST',
      headers: {
        'X-StorageMap-Request': '1',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({})
    });

    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      error: 'Authentication required'
    });
  });
});

test('server protects bodyless logout requests against CSRF', async () => {
  await withServer(async request => {
    const rejectedResponse = await request('/api/auth/logout', {
      method: 'POST'
    });

    assert.equal(rejectedResponse.status, 403);

    const acceptedResponse = await request('/api/auth/logout', {
      method: 'POST',
      headers: {
        'X-StorageMap-Request': '1'
      }
    });

    assert.equal(acceptedResponse.status, 204);
  });
});

test('server does not grant cross-origin API access', async () => {
  await withServer(async request => {
    const response = await request('/api/auth/logout', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://example.com',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'x-storagemap-request'
      }
    });

    assert.equal(
      response.headers.get('access-control-allow-origin'),
      null
    );

    assert.equal(
      response.headers.get('access-control-allow-headers'),
      null
    );

    assert.equal(
      response.headers.get('access-control-allow-credentials'),
      null
    );
  });
});

test('server rejects malformed JSON with a JSON error response', async () => {
  await withServer(async request => {
    const response = await request('/api/auth/register', {
      method: 'POST',
      headers: {
        'X-StorageMap-Request': '1',
        'Content-Type': 'application/json'
      },
      body: '{"username":'
    });

    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      error: 'Invalid JSON request body'
    });
  });
});

test('server rejects JSON request bodies exceeding the size limit', async () => {
  await withServer(async request => {
    const response = await request('/api/items', {
      method: 'POST',
      headers: {
        'X-StorageMap-Request': '1',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        description: 'a'.repeat(100 * 1024)
      })
    });

    assert.equal(response.status, 413);
    assert.deepEqual(await response.json(), {
      error: 'Request body too large'
    });
  });
});

test('server accepts JSON request bodies within the size limit', async () => {
  await withServer(async request => {
    const response = await request('/api/items', {
      method: 'POST',
      headers: {
        'X-StorageMap-Request': '1',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        description: 'a'.repeat(99 * 1024)
      })
    });

    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      error: 'Authentication required'
    });
  });
});

test('server rejects unsupported JSON request charsets', async () => {
  await withServer(async request => {
    const response = await request('/api/auth/register', {
      method: 'POST',
      headers: {
        'X-StorageMap-Request': '1',
        'Content-Type': 'application/json; charset=iso-8859-1'
      },
      body: '{}'
    });

    assert.equal(response.status, 415);
    assert.deepEqual(await response.json(), {
      error: 'Unsupported request body encoding'
    });
  });
});

test('server rejects unsupported request body encodings', async () => {
  await withServer(async request => {
    const response = await request('/api/auth/register', {
      method: 'POST',
      headers: {
        'X-StorageMap-Request': '1',
        'Content-Type': 'application/json',
        'Content-Encoding': 'unsupported'
      },
      body: '{}'
    });

    assert.equal(response.status, 415);
    assert.deepEqual(await response.json(), {
      error: 'Unsupported request body encoding'
    });
  });
});

test('server hides internal details when unexpected API errors occur', async t => {
  const prepareMock = t.mock.method(db, 'prepare', () => {
    throw new Error('Sensitive internal database error');
  });

  const consoleErrorMock = t.mock.method(console, 'error', () => {});

  await withServer(async request => {
    const response = await request('/api/auth/me', {
      headers: {
        Cookie: `storagemap_session=${'a'.repeat(64)}`
      }
    });

    assert.equal(response.status, 500);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {
      error: 'Internal server error'
    });

    assert.equal(prepareMock.mock.callCount(), 1);
    assert.equal(consoleErrorMock.mock.callCount(), 1);
    assert.deepEqual(
      consoleErrorMock.mock.calls[0].arguments,
      ['Unexpected API error']
    );
  });
});
