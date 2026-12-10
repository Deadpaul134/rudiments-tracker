// Cloudflare Pages Function: read-only progress feed for the mentor agent.
//
// GET /api/mentor[?since=YYYY-MM-DD | ?days=N]   Authorization: Bearer <token>
//
// Checks, in order: method (405) -> configuration (503) -> token (401) -> query (400) -> data.
// Config (Pages env, production only):
//   MENTOR_TOKEN_SHA256  hex SHA-256 of the bearer token (secret). The token itself is never stored.
//   MENTOR_USER_ID       Google `sub` of the one account this endpoint exposes (users.sub / user_records.user_sub).
// Only SELECT statements; no CORS (server-to-server only). Response format: docs/mentor-api.md.

import { buildView, loadAccount, parseWindow } from '../../lib/server/mentor.js';

const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

function reply(body, status = 200, extra) {
  return new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...(extra || {}) } });
}

/** Constant-time string compare: always walks the longer input, no early exit. */
export function timingSafeEqual(a, b) {
  a = String(a); b = String(b);
  const n = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export async function sha256Hex(s) {
  const buf = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s))));
  let out = '';
  for (const b of buf) out += b.toString(16).padStart(2, '0');
  return out;
}

function configured(env) {
  return !!(env && env.DB &&
    typeof env.MENTOR_TOKEN_SHA256 === 'string' && /^[0-9a-fA-F]{64}$/.test(env.MENTOR_TOKEN_SHA256.trim()) &&
    typeof env.MENTOR_USER_ID === 'string' && env.MENTOR_USER_ID.trim());
}

async function authorized(request, env) {
  const m = /^Bearer[ \t]+(\S{1,1024})[ \t]*$/i.exec(request.headers.get('Authorization') || '');
  if (!m) return false;
  return timingSafeEqual(await sha256Hex(m[1]), env.MENTOR_TOKEN_SHA256.trim().toLowerCase());
}

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return reply({ error: 'method not allowed' }, 405, { Allow: 'GET' });
  if (!configured(env)) return reply({ error: 'not configured' }, 503);
  if (!(await authorized(request, env))) return reply({ error: 'unauthorized' }, 401, { 'WWW-Authenticate': 'Bearer' });

  const now = Date.now();
  const win = parseWindow(new URL(request.url).searchParams, now);
  if (win.error) return reply({ error: 'bad request', detail: win.error }, 400);

  try {
    const acct = await loadAccount(env.DB, env.MENTOR_USER_ID.trim());
    if (acct.notMigrated) return reply({ error: 'not migrated' }, 503);
    if (!acct.user && !acct.rows.length) return reply({ error: 'unknown user' }, 404);
    return reply(buildView(acct, win, now));
  } catch (e) {
    return reply({ error: 'internal' }, 500);
  }
}
