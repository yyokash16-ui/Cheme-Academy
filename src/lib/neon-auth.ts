import { createAuthClient } from '@neondatabase/auth';
import { BetterAuthReactAdapter } from '@neondatabase/auth/react/adapters';

export const neonAuthUrl = (import.meta.env.VITE_NEON_AUTH_URL || '').trim().replace(/\/$/, '');
const unavailable = async () => ({ error: { message: 'Sign-in is not configured for this build. Ask the academy owner for the pilot link.' } });
// Never have a preview or developer build silently contact the live auth tenant.
export const neonAuth: any = neonAuthUrl ? createAuthClient(
  neonAuthUrl,
  { adapter: BetterAuthReactAdapter() }
) : {
  useSession: () => ({ data: null, isPending: false }),
  signUp: { email: unavailable }, signIn: { email: unavailable },
  resetPassword: unavailable, getJWTToken: async () => null, signOut: unavailable
};
