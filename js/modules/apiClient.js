/* ============================================================
   APICLIENT.JS — Cliente HTTP para a API Backend (/api/v1/*)
   ------------------------------------------------------------
   Comunicação autenticada com o backend Fastify usando o mesmo
   Bearer JWT da sessão Supabase. Falhas de rede degradam com
   segurança para o cache local sem travar a interface.
   ============================================================ */

import * as supabase from './supabase.js';

function getToken() {
  const session = supabase.loadSession();
  return session && session.access_token ? session.access_token : '';
}

/**
 * Executa uma requisição JSON para o backend Node.js.
 * @param {string} path - Caminho começando com /api/v1/...
 * @param {Object} [options] - { method, body, timeoutMs, requireToken }
 */
async function apiRequest(path, options = {}) {
  const token = getToken();
  if (options.requireToken !== false && !token) {
    throw new Error('Sessão não autenticada.');
  }

  const headers = { Accept: 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs || 15000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(path, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    if (res.status === 204) return null;

    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      const err = new Error((data && data.message) || `Erro na API (${res.status})`);
      err.status = res.status;
      err.code = data && data.error;
      throw err;
    }

    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function getHealth() {
  return apiRequest('/api/v1/health', { requireToken: false, timeoutMs: 4000 });
}

export async function getMe() {
  return apiRequest('/api/v1/me', { timeoutMs: 6000 });
}

export async function getBootstrap() {
  return apiRequest('/api/v1/bootstrap', { timeoutMs: 8000 });
}

export async function getBases() {
  return apiRequest('/api/v1/bases', { timeoutMs: 8000 });
}

export async function putBases(bases, replaceAll = true) {
  return apiRequest('/api/v1/bases', {
    method: 'PUT',
    body: { bases: Array.isArray(bases) ? bases : [], replaceAll: Boolean(replaceAll) },
    timeoutMs: 10000,
  });
}

export async function createBase(base) {
  return apiRequest('/api/v1/bases', {
    method: 'POST',
    body: base,
    timeoutMs: 8000,
  });
}

export async function updateBase(id, patch) {
  return apiRequest(`/api/v1/bases/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: patch,
    timeoutMs: 8000,
  });
}

export async function deleteBase(id) {
  return apiRequest(`/api/v1/bases/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    timeoutMs: 8000,
  });
}

export async function getFinancialSettings() {
  return apiRequest('/api/v1/finance/settings', { timeoutMs: 8000 });
}

export async function putFinancialSettings(settings) {
  return apiRequest('/api/v1/finance/settings', {
    method: 'PUT',
    body: { settings },
    timeoutMs: 10000,
  });
}

export async function postAccessLog(evento) {
  return apiRequest('/api/v1/access-logs', {
    method: 'POST',
    body: { evento },
    timeoutMs: 3000,
  });
}

export async function getAccessLogs(filters = {}) {
  const params = new URLSearchParams();
  if (filters.limit) params.set('limit', String(filters.limit));
  if (filters.email) params.set('email', String(filters.email));
  if (filters.evento) params.set('evento', String(filters.evento));
  const qs = params.toString();
  return apiRequest(`/api/v1/access-logs${qs ? `?${qs}` : ''}`, { timeoutMs: 8000 });
}

export async function getAiStatus() {
  return apiRequest('/api/v1/ai/status', { timeoutMs: 5000 });
}

export async function parseReceiptViaServer(imageBase64, apiKey = '') {
  return apiRequest('/api/v1/ai/parse-receipt', {
    method: 'POST',
    body: { imageBase64, ...(apiKey ? { apiKey } : {}) },
    timeoutMs: 45000,
  });
}

export async function getOrders(filters = {}) {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', String(filters.status));
  if (filters.from) params.set('from', String(filters.from));
  if (filters.to) params.set('to', String(filters.to));
  if (filters.limit) params.set('limit', String(filters.limit));
  const qs = params.toString();
  return apiRequest(`/api/v1/orders${qs ? `?${qs}` : ''}`, { timeoutMs: 10000 });
}

export async function createOrder(orderPayload) {
  return apiRequest('/api/v1/orders', {
    method: 'POST',
    body: orderPayload,
    timeoutMs: 10000,
  });
}

export async function updateOrder(id, orderPayload) {
  return apiRequest(`/api/v1/orders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: orderPayload,
    timeoutMs: 10000,
  });
}

export async function deleteOrder(id) {
  return apiRequest(`/api/v1/orders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    timeoutMs: 8000,
  });
}

export async function createPublicOrder(orderPayload) {
  return apiRequest('/api/v1/public/orders', {
    method: 'POST',
    body: orderPayload,
    requireToken: false,
    timeoutMs: 12000,
  });
}
