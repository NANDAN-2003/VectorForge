let cachedCsrfToken = '';

function readCookie(name) {
  if (typeof document === 'undefined') return '';
  const prefix = `${name}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return '';
}

export function setCsrfToken(token) {
  if (token) cachedCsrfToken = token;
}

export class ApiError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function apiRequest(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };

  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = readCookie('vf_csrf') || cachedCsrfToken;
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
  }

  const res = await fetch(path, {
    ...options,
    method,
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (data?.csrfToken) {
    cachedCsrfToken = data.csrfToken;
  }

  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.error?.code || 'REQUEST_FAILED',
      data?.error?.message || `Request failed (${res.status})`,
      data?.error?.details,
    );
  }

  return data;
}

export const authApi = {
  me: () => apiRequest('/api/auth/me'),
  register: (payload) => apiRequest('/api/auth/register', { method: 'POST', body: payload }),
  login: (payload) => apiRequest('/api/auth/login', { method: 'POST', body: payload }),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),
  logoutAll: () => apiRequest('/api/auth/logout-all', { method: 'POST' }),
  changePassword: (payload) => apiRequest('/api/auth/change-password', { method: 'POST', body: payload }),
  forgotPassword: (email) => apiRequest('/api/auth/forgot-password', { method: 'POST', body: { email } }),
  resetPassword: (payload) => apiRequest('/api/auth/reset-password', { method: 'POST', body: payload }),
};

export const usersApi = {
  updateProfile: (displayName) => apiRequest('/api/users/me', { method: 'PATCH', body: { displayName } }),
  getAuditEvents: () => apiRequest('/api/users/me/audit?limit=25'),
};

export const projectsApi = {
  list: ({ q = '', sort = 'updated_desc', page = 1, limit = 24 } = {}) => {
    const params = new URLSearchParams({
      q,
      sort,
      page: String(page),
      limit: String(limit),
    });
    return apiRequest(`/api/projects?${params.toString()}`);
  },
  get: (id) => apiRequest(`/api/projects/${id}`),
  create: (payload) => apiRequest('/api/projects', { method: 'POST', body: payload }),
  update: (id, payload) => apiRequest(`/api/projects/${id}`, { method: 'PUT', body: payload }),
  duplicate: (id) => apiRequest(`/api/projects/${id}/duplicate`, { method: 'POST' }),
  remove: (id) => apiRequest(`/api/projects/${id}`, { method: 'DELETE' }),
  importSvg: (id, svgText) => apiRequest(`/api/projects/${id}/import-svg`, { method: 'POST', body: { svgText } }),
};

export const versionsApi = {
  list: (projectId) => apiRequest(`/api/projects/${projectId}/versions`),
  get: (projectId, versionId) => apiRequest(`/api/projects/${projectId}/versions/${versionId}`),
  createSnapshot: (projectId, label) =>
    apiRequest(`/api/projects/${projectId}/versions`, { method: 'POST', body: { label } }),
  restore: (projectId, versionId) =>
    apiRequest(`/api/projects/${projectId}/versions/${versionId}/restore`, { method: 'POST' }),
};
