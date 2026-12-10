import { createRemoteJWKSet, jwtVerify } from 'jose';
import { isVerifiedConfiguredOwner } from './account-access.ts';
import { ensureAcademySchema } from './schema.ts';

let cached: { base: string; keySet: ReturnType<typeof createRemoteJWKSet> } | undefined;

export function getBearerToken(req: any): string {
  const header = req.headers?.authorization;
  return typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

export async function verifyAcademySubject(token: string): Promise<string | null> {
  if (!token) return null;
  try {
    const base = (process.env.NEON_AUTH_URL || '').trim().replace(/\/$/, '');
    if (!base) return null;
    if (cached?.base !== base) cached = { base, keySet: createRemoteJWKSet(new URL(base + '/.well-known/jwks.json')) };
    const { payload } = await jwtVerify(token, cached.keySet, {
      ...(process.env.NEON_AUTH_ISSUER ? { issuer: process.env.NEON_AUTH_ISSUER } : {}),
      ...(process.env.NEON_AUTH_AUDIENCE ? { audience: process.env.NEON_AUTH_AUDIENCE } : {})
    });
    return typeof payload.sub === 'string' && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

export function approvedLearningRole(row: any, configuredOwnerEmail: unknown): 'owner' | 'tutor' | 'student' | null {
  if (row?.email_verified !== true || row?.approval_status !== 'approved') return null;
  if (row.role === 'owner') return isVerifiedConfiguredOwner(row.email, row.email_verified, configuredOwnerEmail) ? 'owner' : null;
  return row.role === 'tutor' || row.role === 'student' ? row.role : null;
}

export async function getLearningMember(sql: any, subject: string) {
  await ensureAcademySchema(sql);
  const rows = await sql`
    select up.id, up.role, up.approval_status, au.email, au."emailVerified" as email_verified
    from neon_auth."user" au
    join public.user_profiles up on up.id = au.id::text or
      (up.role = 'owner' and lower(up.email) = lower(au.email))
    where au.id::text = ${subject} and lower(up.email) = lower(au.email)
    order by (up.role = 'owner') desc
    limit 1
  `;
  const role = approvedLearningRole(rows[0], process.env.OWNER_EMAIL);
  return role ? { id: String(rows[0].id), role } : null;
}

export function safeLearningUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
