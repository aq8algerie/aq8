import type { ClientPackage } from '../types';
import { isPackageExpired } from './packageRules';

export function usableClientPackages(packages: ClientPackage[], clientId: string, centerId: string, now = new Date()) {
  return packages.filter(p => p.clientId === clientId && p.centerId === centerId && p.status === 'active' &&
    Number.isInteger(p.sessionsRemaining) && p.sessionsRemaining > 0 && !isPackageExpired(p, now));
}

export function effectivePackageStatus(pkg: ClientPackage, now = new Date()): ClientPackage['status'] {
  return pkg.status === 'active' && isPackageExpired(pkg, now) ? 'expired' : pkg.status;
}
