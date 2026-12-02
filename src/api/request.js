
let sessionVersion = 0;
let unauthorizedHandler = null;

export function advanceSessionVersion() {
  sessionVersion += 1;
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

async function readError(response) {
  try {
    const data = await response.json();
    return data.error || 'Something went wrong';
  } catch {
    return 'Something went wrong';
  }
}

export async function request(url, options = {}) {
  const requestSessionVersion = sessionVersion;
  const method = (options.method || 'GET').toUpperCase();
  const requiresCsrfHeader = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  const response = await fetch(url, {
    ...options,
    ...(requiresCsrfHeader
      ? {
        headers: {
          ...options.headers,
          'X-StorageMap-Request': '1'
        }
      }
      : {}),
    credentials: 'same-origin'
  });

  if (!response.ok) {
    const error = new Error(await readError(response));
    error.status = response.status;

    if (
      response.status === 401 &&
      !url.startsWith('/api/auth/') &&
      requestSessionVersion === sessionVersion
    ) {
      unauthorizedHandler?.();
    }

    throw error;
  }

  if (response.status === 204) {
    return;
  }

  return response.json();
}
