import assert from 'node:assert/strict';
import type { Center, Package, Service } from '../src/types';

export const TARGET_CENTER_IDS = ['center-1', 'center-2'] as const;
export const CONFIRMED_OFFERS = [
  { id: 'pkg-synergie', name: '8 séances AQ8 + 1 Wonder', aq8: 8, wonder: 1, price: 15000 },
  { id: 'pkg-focus-aq8', name: '12 séances AQ8', aq8: 12, wonder: 0, price: 22000 },
  { id: 'pkg-duo-equilibre', name: '6 séances AQ8 + 2 Wonder', aq8: 6, wonder: 2, price: 22000 },
  { id: 'pkg-transfo-intense', name: '4 séances AQ8 + 4 Wonder', aq8: 4, wonder: 4, price: 26000 },
  { id: 'pkg-focus-wonder', name: '8 séances Wonder', aq8: 0, wonder: 8, price: 35000 },
];

// Center overrides only: retain existing definitions/IDs for purchased-package history.
export function buildConfirmedCenterPricing(center: Center, globalPackages: Package[], globalServices: Service[]) {
  assert(TARGET_CENTER_IDS.some(id => id === center.id), 'Centre hors périmètre');
  const packages = structuredClone(center.customPackages?.length ? center.customPackages : globalPackages);
  const services = structuredClone(center.customServices?.length ? center.customServices : globalServices);
  const packagePrices = { ...center.customPackagePrices };
  const active: string[] = [];
  for (const offer of CONFIRMED_OFFERS) {
    const matches = packages.filter(p => !p.isFlexible && p.sessionsCount === offer.aq8 + offer.wonder &&
      p.aq8Sessions === offer.aq8 && p.wonderSessions === offer.wonder &&
      p.type === (offer.aq8 && offer.wonder ? 'mix' : offer.aq8 ? 'aq8' : 'wonder'));
    let pkg = matches.find(p => p.id === offer.id) || matches[0];
    if (!pkg) {
      assert(!packages.some(p => p.id === offer.id), 'ID existant avec une autre composition');
      pkg = { id: offer.id, name: offer.name, type: offer.aq8 && offer.wonder ? 'mix' : offer.aq8 ? 'aq8' : 'wonder',
        sessionsCount: offer.aq8 + offer.wonder, aq8Sessions: offer.aq8, wonderSessions: offer.wonder,
        price: offer.price, description: offer.name };
      packages.push(pkg);
    }
    packagePrices[pkg.id] = offer.price;
    active.push(pkg.id);
  }
  for (const type of ['aq8', 'wonder'] as const) {
    const price = type === 'aq8' ? 2000 : 7000;
    let pkg = packages.find(p => p.isFlexible && p.type === type && p.sessionsCount === 1);
    if (!pkg) {
      const id = `pkg-seance-libre-${type}`;
      assert(!packages.some(p => p.id === id), 'ID séance unitaire incompatible');
      pkg = { id, name: `Séance libre ${type === 'aq8' ? 'AQ8' : 'Wonder'}`, type, sessionsCount: 1,
        aq8Sessions: type === 'aq8' ? 1 : 0, wonderSessions: type === 'wonder' ? 1 : 0,
        isFlexible: true, price, description: 'Séances à la carte, facturées à l’unité.' };
      packages.push(pkg);
    }
    packagePrices[pkg.id] = price;
    active.push(pkg.id);
    assert(services.some(s => s.type === type), `Prestation ${type} absente`);
  }
  const servicePrices = { ...center.customServicePrices };
  const standardServiceIds: string[] = [];
  for (const type of ['aq8', 'wonder'] as const) {
    const candidates = services.filter(s => s.type === type && !/duo|combin|mix|privé|prive/i.test(s.name));
    assert.equal(candidates.length, 1, `Prestation unitaire ${type} ambiguë`);
    servicePrices[candidates[0].id] = type === 'aq8' ? 2000 : 7000;
    standardServiceIds.push(candidates[0].id);
  }
  return { customPackages: packages, customActivePackages: active, customPackagePrices: packagePrices,
    customServices: services, customActiveServices: [...new Set([...(center.customActiveServices || services.map(s => s.id)), ...standardServiceIds])], customServicePrices: servicePrices };
}
