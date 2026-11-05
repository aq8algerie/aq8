import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { INITIAL_PACKAGES, INITIAL_SERVICES } from '../src/mockData';
import type { Center } from '../src/types';
import { buildConfirmedCenterPricing, TARGET_CENTER_IDS } from './confirmed-center-pricing';

const execute = process.argv.includes('--execute');
assert(process.argv.slice(2).every(a => a === '--execute'));
const require = createRequire(import.meta.url);
const auth = require(path.join(process.env.APPDATA!, 'npm/node_modules/firebase-tools/lib/auth.js'));
const owner = auth.getAllAccounts().find((a: any) => a.user.email === 'aq8algerie@gmail.com');
assert(owner, 'Reconnexion du compte propriétaire requise');
const token = await auth.getAccessToken(owner.tokens.refresh_token, []);
const project = 'aq8algerie-4f675';
const root = `projects/${project}/databases/(default)/documents`;
async function api(resource: string, body?: unknown): Promise<any> {
  const response = await fetch('https://firestore.googleapis.com/v1/' + resource, {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(60000),
  });
  const data = await response.json();
  assert(response.ok && !data.error && !(Array.isArray(data) && data.some(r => r.error)), `Firestore HTTP ${response.status}`);
  return data;
}
function decode(v: any): any {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, v]) => [k, decode(v)]));
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  return null;
}
function encode(v: any): any {
  if (v === null) return { nullValue: null };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  if (typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, v]) => [k, encode(v)])) } };
  if (typeof v === 'number') return { doubleValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  return { stringValue: v };
}
const fields = (v: any) => encode(v).mapValue.fields;
const unpack = (d: any) => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, decode(v)]));
const canonical = (v: any): any => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
const same = (a: any, b: any) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
assert.equal((await api(`projects/${project}/databases/(default)`)).databaseEdition, 'STANDARD');
async function list(collection: string) {
  const result = [];
  let pageToken = '';
  do {
    const response = await api(`${root}/${collection}?pageSize=1000${pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''}`);
    result.push(...(response.documents || []));
    pageToken = response.nextPageToken || '';
  } while (pageToken);
  return result;
}
const [centers, packages, services] = await Promise.all([list('centers'), list('packages'), list('services')]);
const writes: any[] = [], changes = [];
for (const id of TARGET_CENTER_IDS) {
  const doc = centers.find(d => d.name === `${root}/centers/${id}`);
  assert(doc, `Centre ${id} absent`);
  const center = { ...unpack(doc), id } as Center;
  assert(id === 'center-1' ? /bir\s*khadem/i.test(center.name) : /ouled\s*fayet/i.test(center.name));
  const update = buildConfirmedCenterPricing(center,
    packages.length ? packages.map(d => ({ ...unpack(d), id: d.name.split('/').at(-1) })) as any : INITIAL_PACKAGES,
    services.length ? services.map(d => ({ ...unpack(d), id: d.name.split('/').at(-1) })) as any : INITIAL_SERVICES);
  if (Object.entries(update).every(([key, value]) => same((center as any)[key], value))) continue;
  writes.push({ update: { name: doc.name, fields: fields(update) }, updateMask: { fieldPaths: Object.keys(update) }, currentDocument: { updateTime: doc.updateTime } });
  changes.push({ id, name: center.name, update });
}
const out = path.resolve('db-audit/out/confirmed-center-pricing-2026-11-05');
await fs.mkdir(out, { recursive: true });
await fs.writeFile(path.join(out, 'plan.json'), JSON.stringify({ project, changes, centerWrites: writes.length }, null, 2));
console.log(JSON.stringify({ mode: execute ? 'execute' : 'dry-run', centers: changes.map(c => c.name), centerWrites: writes.length }));
if (execute && writes.length) {
  const now = new Date().toISOString();
  writes.push({ update: { name: `${root}/audit_logs/center-pricing-${Date.now()}`, fields: fields({
    timestamp: now, userId: 'firebase-admin-owner-confirmation', role: 'super_admin', action: 'UPDATE_CONFIRMED_CENTER_PRICING',
    targetIds: changes.map(c => c.id), details: 'Catalogue et tarifs confirmés : cinq packs, AQ8 2000 DZD, Wonder 7000 DZD. Aucun abonnement, paiement ou réservation modifié.',
  }) }, currentDocument: { exists: false } });
  await fs.writeFile(path.join(out, `backup-${now.replace(/[:.]/g, '-')}.json`), JSON.stringify({ centers, packages, services, writes }, null, 2));
  await api(root + ':commit', { writes });
  const after = await list('centers');
  for (const before of centers) {
    const post = after.find(d => d.name === before.name);
    assert(post);
    const change = changes.find(c => before.name === `${root}/centers/${c.id}`);
    assert(same(unpack(post), { ...unpack(before), ...(change?.update || {}) }), 'Écart après écriture');
  }
  await fs.writeFile(path.join(out, 'result.json'), JSON.stringify({ verified: true, centers: changes.map(c => c.id), writes: writes.length, timestamp: now }, null, 2));
  console.log('Mise à jour vérifiée ; autres centres inchangés.');
}
process.exit(0);
