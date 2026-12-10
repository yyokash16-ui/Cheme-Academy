import { neon } from '@neondatabase/serverless';
import { getBearerToken, getLearningMember, isUuid, verifyAcademySubject } from './_lib/learning-access.ts';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const subject = await verifyAcademySubject(getBearerToken(req));
  if (!subject) return res.status(401).json({ ok: false, error: 'Sign in required' });
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return res.status(503).json({ ok: false, error: 'Database not configured' });
  const courseId = req.body?.courseId;
  if (req.method === 'POST' && !isUuid(courseId)) return res.status(400).json({ ok: false, error: 'Choose a valid course' });

  try {
    const sql = neon(databaseUrl);
    const member = await getLearningMember(sql, subject);
    if (!member || member.role !== 'student') return res.status(403).json({ ok: false, error: 'Approved student access required' });
    if (req.method === 'GET') {
      const rows = await sql`select course_id as "courseId", status from public.enrollment_requests where student_user_id = ${member.id}`;
      return res.status(200).json({ ok: true, enrollments: rows });
    }
    const course = await sql`select id from public.courses where id = ${courseId} and status = 'published' and access_type = 'approval_required'`;
    if (!course.length) return res.status(404).json({ ok: false, error: 'This course does not accept enrolment requests.' });
    const inserted = await sql`
      insert into public.enrollment_requests (student_user_id, course_id) values (${member.id}, ${courseId})
      on conflict (student_user_id, course_id) do nothing returning status
    `;
    const rows = inserted.length ? inserted : await sql`
      select status from public.enrollment_requests where student_user_id = ${member.id} and course_id = ${courseId}
    `;
    if (!rows.length) return res.status(503).json({ ok: false, error: 'Could not save the request. Please try again.' });
    return res.status(inserted.length ? 201 : 200).json({ ok: true, courseId, status: rows[0].status });
  } catch {
    return res.status(503).json({ ok: false, error: 'Could not load or save enrolment. Please try again.' });
  }
}
