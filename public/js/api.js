let onUnauthorized = null;

export function onUnauth(fn) {
  onUnauthorized = fn;
}

async function request(method, path, payload) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: payload === undefined ? {} : { 'content-type': 'application/json' },
      body: payload === undefined ? undefined : JSON.stringify(payload)
    });
  } catch (err) {
    const e = new Error('Cannot reach the local server. Is it running?');
    e.offline = true;
    throw e;
  }
  if (res.status === 401) {
    onUnauthorized?.();
    throw new Error('unauthorized');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body = {}) => request('POST', path, body),
  del: (path) => request('DELETE', path)
};
