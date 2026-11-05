import type { ClientPackage, Package } from '../types';

export function initialTechnologyCredits(pkg: Package, count: number) {
  if (pkg.isFlexible && pkg.type !== 'mix') return { technologyCredits: { aq8: pkg.type === 'aq8' ? count : 0, wonder: pkg.type === 'wonder' ? count : 0 } };
  if (Number.isInteger(pkg.aq8Sessions) && Number.isInteger(pkg.wonderSessions) &&
    pkg.aq8Sessions! + pkg.wonderSessions! === count) {
    return { technologyCredits: { aq8: pkg.aq8Sessions!, wonder: pkg.wonderSessions! } };
  }
  return {};
}

export function changeSessionCredit(pkg: ClientPackage, type: 'aq8' | 'wonder', delta: -1 | 1) {
  const remaining = pkg.sessionsRemaining + delta;
  if (!Number.isInteger(remaining) || remaining < 0 || remaining > pkg.totalSessions) throw new Error('Solde de séances incohérent.');
  const credits = pkg.technologyCredits;
  if (credits && (!Number.isInteger(credits.aq8) || !Number.isInteger(credits.wonder) || credits.aq8 < 0 || credits.wonder < 0 || credits[type] + delta < 0 || credits.aq8 + credits.wonder !== pkg.sessionsRemaining)) {
    throw new Error(`Aucun crédit ${type === 'aq8' ? 'AQ8' : 'Wonder'} disponible ou solde incohérent.`);
  }
  return { sessionsRemaining: remaining, status: remaining === 0 ? 'completed' as const : 'active' as const,
    ...(credits ? { technologyCredits: { ...credits, [type]: credits[type] + delta } } : {}) };
}
