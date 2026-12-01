import React from 'react';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'Event', 'KeyboardEvent', 'MutationObserver']) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : (dom.window as any)[key], configurable: true });
}
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
(globalThis as any).React = React;
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const { render, screen, cleanup, waitFor } = await import('@testing-library/react');
const user = (await import('@testing-library/user-event')).default.setup({ document: dom.window.document });
const { auth } = await import('../src/lib/firebase');
const { CrmPortal } = await import('../src/components/CrmPortal');
const identity = { uid: 'session-test', getIdToken: async () => 'fake-test-token' } as any;
const previousUser = auth.currentUser;
const previousFetch = globalThis.fetch;
const results: unknown[] = [];
let available = false;
let financialAccess = false;
let requests = 0;
try {
  (auth as any).currentUser = identity;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/crm-session');
    assert.equal((options?.headers as Record<string, string>).Authorization, 'Bearer fake-test-token');
    requests++;
    return available ? Response.json({ ok: true, profile: { uid: identity.uid, role: 'center_manager', centerId: 'center-5', name: 'Test Manager', canReadFinances: financialAccess } })
      : Response.json({ error: 'Service indisponible' }, { status: 503 });
  };
  render(<CrmPortal centers={[]} initialError="Connexion temporairement indisponible" onLoginSuccess={(...args) => results.push(args)} />);
  await user.click(screen.getByRole('button', { name: 'Réessayer la vérification' }));
  await waitFor(() => assert.equal(requests, 2));
  assert.equal(auth.currentUser, identity);
  assert.equal(results.length, 0);
  available = true;
  await user.click(screen.getByRole('button', { name: 'Réessayer la vérification' }));
  await waitFor(() => assert.deepEqual(results, [['center_manager', 'center-5', 'Test Manager', false]]));
  assert.equal(requests, 3);
  cleanup();
  financialAccess = true;
  render(<CrmPortal centers={[]} initialError="Reconnexion du gérant" onLoginSuccess={(...args) => results.push(args)} />);
  await user.click(screen.getByRole('button', { name: 'Réessayer la vérification' }));
  await waitFor(() => assert.deepEqual(results[1], ['center_manager', 'center-5', 'Test Manager', true]));
  console.log('ok - CRM access verification retries from the actual login form after a temporary failure');
} finally {
  globalThis.fetch = previousFetch;
  (auth as any).currentUser = previousUser;
  cleanup();
  dom.window.close();
}
process.exit(0);
