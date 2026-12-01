import type { User } from 'firebase/auth';

export type CrmSessionProfile = {
  uid: string;
  role: 'super_admin' | 'center_manager';
  centerId: string | null;
  name: string;
  canReadFinances: boolean;
};

export class CrmSessionError extends Error {
  constructor(message: string, public readonly status = 0) {
    super(message);
    this.name = 'CrmSessionError';
  }
}

export function mustEndCrmSession(error: unknown): boolean {
  if (error instanceof CrmSessionError) return error.status === 401 || error.status === 403;
  const code = (error as { code?: string })?.code;
  return ['auth/user-disabled', 'auth/user-token-expired', 'auth/invalid-user-token'].includes(code || '');
}

const pending = new WeakMap<User, Promise<CrmSessionProfile>>();
const temporaryError = 'La connexion est trop lente ou momentanément indisponible. Réessayez la vérification de votre accès.';

async function requestSession(user: User, refreshToken: boolean): Promise<CrmSessionProfile> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new CrmSessionError(temporaryError));
    }, 15000);
  });
  try {
    return await Promise.race([timeout, (async () => {
      const token = await user.getIdToken(refreshToken);
      const response = await fetch('/api/crm-session', {
        method: 'POST', cache: 'no-store', signal: controller.signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new CrmSessionError(result.error || temporaryError, response.status);
      const profile = result.profile as CrmSessionProfile;
      if (!result.ok || profile?.uid !== user.uid || !['super_admin', 'center_manager'].includes(profile.role) ||
        (profile.role === 'center_manager' && !profile.centerId) || typeof profile.canReadFinances !== 'boolean') {
        throw new CrmSessionError(temporaryError, 503);
      }
      return profile;
    })()]);
  } finally {
    clearTimeout(timer!);
  }
}

async function verifySession(user: User): Promise<CrmSessionProfile> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await requestSession(user, attempt > 0);
    } catch (error) {
      if (error instanceof CrmSessionError && error.status === 403) throw error;
      if (attempt === 1 || (mustEndCrmSession(error) && !(error instanceof CrmSessionError && error.status === 401))) {
        if (error instanceof CrmSessionError || mustEndCrmSession(error)) throw error;
        throw new CrmSessionError(temporaryError);
      }
    }
  }
  throw new CrmSessionError(temporaryError);
}

// Login and session restoration share only the current request, never cached rights.
export function loadCrmSession(user: User): Promise<CrmSessionProfile> {
  const existing = pending.get(user);
  if (existing) return existing;
  const request = verifySession(user);
  pending.set(user, request);
  void request.then(() => pending.delete(user), () => pending.delete(user));
  return request;
}
