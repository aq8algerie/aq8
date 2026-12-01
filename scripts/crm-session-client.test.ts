import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { User } from 'firebase/auth';
import { CrmSessionError, loadCrmSession, mustEndCrmSession } from '../src/lib/crmSessionClient';

const profile = { uid: 'test-user', role: 'center_manager', centerId: 'center-5', name: 'Test', canReadFinances: false };
const response = () => Response.json({ ok: true, profile });
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const user = (refreshes: boolean[] = []) => ({ uid: profile.uid, getIdToken: async (refresh: boolean) => { refreshes.push(refresh); return 'fake-test-token'; } } as User);

test('a profile taking more than eight seconds succeeds and concurrent login shares one request', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  context.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return new Promise<Response>(resolve => setTimeout(() => resolve(response()), 9000));
  });
  const identity = user();
  const first = loadCrmSession(identity);
  assert.equal(first, loadCrmSession(identity));
  await flush();
  context.mock.timers.tick(8500);
  await flush();
  assert.equal(calls, 1);
  context.mock.timers.tick(500);
  assert.deepEqual(await first, profile);
});

test('temporary service failures retry and successful rights are never cached', async context => {
  let calls = 0;
  context.mock.method(globalThis, 'fetch', async () => ++calls === 1
    ? Response.json({ error: 'Temporary' }, { status: 503 }) : response());
  const identity = user();
  assert.deepEqual(await loadCrmSession(identity), profile);
  assert.equal(calls, 2);
  await loadCrmSession(identity);
  assert.equal(calls, 3);
});

test('a stale token is refreshed once, but revoked access is rejected', async context => {
  let calls = 0;
  const refreshes: boolean[] = [];
  context.mock.method(globalThis, 'fetch', async () => ++calls === 1
    ? Response.json({ error: 'Token expired' }, { status: 401 }) : response());
  assert.deepEqual(await loadCrmSession(user(refreshes)), profile);
  assert.deepEqual(refreshes, [false, true]);
});

test('denied access does not retry and requires sign-out', async context => {
  let calls = 0;
  context.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return Response.json({ error: 'Access revoked' }, { status: 403 });
  });
  await assert.rejects(loadCrmSession(user()), error => mustEndCrmSession(error));
  assert.equal(calls, 1);
});

test('offline requests are aborted within the bounded retry window and allow a fresh retry', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const signals: AbortSignal[] = [];
  context.mock.method(globalThis, 'fetch', async (_url: unknown, options: RequestInit) => {
    signals.push(options.signal!);
    return new Promise<Response>(() => {});
  });
  const identity = user();
  const attempt = loadCrmSession(identity);
  const rejected = assert.rejects(attempt, error => error instanceof CrmSessionError && !mustEndCrmSession(error));
  await flush();
  context.mock.timers.tick(15000);
  await flush();
  context.mock.timers.tick(15000);
  await rejected;
  assert.equal(signals.length, 2);
  assert(signals.every(signal => signal.aborted));
});
