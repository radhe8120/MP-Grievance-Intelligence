const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';

export function getToken() {
  return localStorage.getItem('mp_grievance_token');
}

export function getRefreshToken() {
  return localStorage.getItem('mp_grievance_refresh_token');
}

export function setTokens(accessToken, refreshToken) {
  if (accessToken) localStorage.setItem('mp_grievance_token', accessToken);
  else localStorage.removeItem('mp_grievance_token');

  if (refreshToken !== undefined) {
    if (refreshToken) localStorage.setItem('mp_grievance_refresh_token', refreshToken);
    else localStorage.removeItem('mp_grievance_refresh_token');
  }
}

export function setToken(token) {
  setTokens(token, token ? undefined : null);
}

function generateNonce() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function tryRefresh() {
  const rt = getRefreshToken();
  if (!rt) return false;
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'MP-Grievance-Client'
      },
      body: JSON.stringify({ refreshToken: rt })
    });
    if (!res.ok) {
      setTokens(null, null);
      return false;
    }
    const data = await res.json();
    setTokens(data.token, data.refreshToken);
    return true;
  } catch {
    return false;
  }
}

export async function apiFetch(path, options = {}, _retried = false) {
  const token = getToken();
  const headers = {
    'X-Requested-With': 'MP-Grievance-Client',
    ...(options.headers || {})
  };
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.reauthToken) {
    headers['X-Reauth-Token'] = options.reauthToken;
  }
  if (options.withReplayProtection) {
    headers['X-Idempotency-Nonce'] = generateNonce();
    headers['X-Request-Timestamp'] = String(Date.now());
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401 && !_retried && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      return apiFetch(path, options, true);
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
}
