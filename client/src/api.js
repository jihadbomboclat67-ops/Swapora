export class ApiError extends Error {
  constructor(message, code, status, data) {
    super(message || 'Request failed');
    this.name = 'ApiError';
    this.code = code || 'REQUEST_FAILED';
    this.status = status || 0;
    this.data = data || null;
  }
}

export async function api(path, options = {}) {
  const { method = 'GET', body, signal } = options;
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers = {};
  if (body !== undefined && body !== null && !isForm) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers,
      body: body === undefined || body === null ? undefined : isForm ? body : JSON.stringify(body),
      signal
    });
  } catch (err) {
    if (err && err.name === 'AbortError') throw err;
    throw new ApiError('Network error. Please check your connection and try again.', 'NETWORK_ERROR', 0);
  }

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (err) {
      data = null;
    }
  }
  if (!response.ok) {
    throw new ApiError(
      (data && data.message) || `Request failed (${response.status})`,
      (data && data.error) || 'REQUEST_FAILED',
      response.status,
      data
    );
  }
  return data;
}

export function formatMoney(cents, currency = 'USD') {
  const value = Number(cents || 0) / 100;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: value % 1 === 0 ? 0 : 2
    }).format(value);
  } catch (err) {
    return `$${value.toFixed(2)}`;
  }
}

export function formatDate(value, locale) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale || undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  } catch (err) {
    return date.toLocaleDateString();
  }
}

export function formatRelative(value, locale) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Math.round((date.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diff);
  let unit;
  let amount;
  if (abs < 60) {
    unit = 'second';
    amount = diff;
  } else if (abs < 3600) {
    unit = 'minute';
    amount = Math.round(diff / 60);
  } else if (abs < 86400) {
    unit = 'hour';
    amount = Math.round(diff / 3600);
  } else if (abs < 86400 * 30) {
    unit = 'day';
    amount = Math.round(diff / 86400);
  } else {
    return formatDate(value, locale);
  }
  try {
    return new Intl.RelativeTimeFormat(locale || undefined, { numeric: 'auto' }).format(amount, unit);
  } catch (err) {
    return formatDate(value, locale);
  }
}

export function cls(...parts) {
  return parts.filter(Boolean).join(' ');
}
