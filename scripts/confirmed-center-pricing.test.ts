import assert from 'node:assert/strict';
import { INITIAL_CENTERS, INITIAL_PACKAGES, INITIAL_SERVICES } from '../src/mockData';
import { buildConfirmedCenterPricing, CONFIRMED_OFFERS } from './confirmed-center-pricing';
for (const center of INITIAL_CENTERS.slice(0, 2)) {
  const before = JSON.stringify({ center, INITIAL_PACKAGES, INITIAL_SERVICES });
  const result = buildConfirmedCenterPricing(center, INITIAL_PACKAGES, INITIAL_SERVICES);
  assert.equal(result.customActivePackages.length, 7);
  for (const offer of CONFIRMED_OFFERS) assert.equal(result.customPackagePrices[offer.id], offer.price);
  assert.equal(result.customPackagePrices['pkg-seance-libre-aq8'], 2000);
  assert.equal(result.customPackagePrices['pkg-seance-libre-wonder'], 7000);
  assert(!result.customActivePackages.includes('pkg-seance-libre'));
  assert.deepEqual(result.customPackages, INITIAL_PACKAGES);
  assert.equal(JSON.stringify({ center, INITIAL_PACKAGES, INITIAL_SERVICES }), before);
  assert.deepEqual(buildConfirmedCenterPricing({ ...center, ...result }, INITIAL_PACKAGES, INITIAL_SERVICES), result);
}
assert.throws(() => buildConfirmedCenterPricing(INITIAL_CENTERS[2], INITIAL_PACKAGES, INITIAL_SERVICES));
console.log('Tarifs : périmètre, montants, compositions, historique et idempotence vérifiés.');
