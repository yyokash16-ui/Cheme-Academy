import { neon } from '@neondatabase/serverless';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const authConfigured = Boolean(process.env.NEON_AUTH_URL && process.env.OWNER_EMAIL);
  if (!authConfigured) return res.status(503).json({ ok: false, authConfigured });
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return res.status(503).json({ ok: false, database: 'not_configured' });
  }

  try {
    const sql = neon(databaseUrl);
    await sql`select 1`;
    return res.status(200).json({ ok: true, database: 'connected', authConfigured });
  } catch {
    // Do not expose connection details or provider error messages publicly.
    return res.status(503).json({ ok: false, database: 'connection_failed' });
  }
}
