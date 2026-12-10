import { getBearerToken, getLearningMember, safeLearningUrl, verifyAcademySubject } from './_lib/learning-access.ts';
import { neon } from '@neondatabase/serverless';

type LiveClassRow = {
  id: string;
  title: string;
  description: string;
  starts_at: string;
  duration_minutes: number;
  status: 'scheduled' | 'completed' | 'cancelled';
  meeting_url: string | null;
};

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const subject = await verifyAcademySubject(getBearerToken(req));
  if (!subject) return res.status(401).json({ ok: false, error: 'Sign in required' });
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return res.status(503).json({ ok: false, error: 'Database not configured' });
  }

  try {
    const sql = neon(databaseUrl);
    const member = await getLearningMember(sql, subject);
    if (!member) return res.status(403).json({ ok: false, error: 'Academy approval and verified email are required.' });
    const staff = member.role !== 'student';
    const rows = await sql`
      select id, title, description, starts_at, duration_minutes, status, meeting_url
      from live_classes
      where status = 'scheduled' and starts_at + (duration_minutes * interval '1 minute') > now()
        and (${staff} or course_id is null or exists (
          select 1 from public.courses c where c.id = live_classes.course_id and c.status = 'published'
          and (c.access_type = 'free' or (c.access_type = 'approval_required' and exists (
            select 1 from public.enrollment_requests er
            where er.course_id = c.id and er.student_user_id = ${member.id} and er.status = 'approved'
          )))
        ))
      order by starts_at asc
      limit 100
    ` as LiveClassRow[];

    return res.status(200).json({
      ok: true,
      classes: rows.map((item) => ({
        id: item.id,
        title: item.title,
        description: item.description,
        startsAt: item.starts_at,
        durationMinutes: item.duration_minutes,
        status: item.status,
        meetingUrl: safeLearningUrl(item.meeting_url)
      }))
    });
  } catch {
    return res.status(503).json({ ok: false, error: 'Unable to load live classes' });
  }
}
