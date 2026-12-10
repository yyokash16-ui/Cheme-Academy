import { getBearerToken, getLearningMember, safeLearningUrl, verifyAcademySubject } from './_lib/learning-access.ts';
import { neon } from '@neondatabase/serverless';

type LessonRow = {
  id: string;
  title: string;
  description: string | null;
  subject_area: string | null;
  video_url: string | null;
  resource_url: string | null;
  sort_order: number;
  course_title: string;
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
      select l.id, l.title, l.description, l.video_url, l.resource_url,
             l.sort_order, c.title as course_title, coalesce(l.subject_area, c.subject_area) as subject_area
      from lessons l
      inner join courses c on c.id = l.course_id
      where l.status = 'published' and c.status = 'published'
        and (${staff} or c.access_type = 'free' or (c.access_type = 'approval_required' and exists (
          select 1 from public.enrollment_requests er
          where er.course_id = c.id and er.student_user_id = ${member.id} and er.status = 'approved'
        )))
      order by c.title asc, l.sort_order asc
      limit 200
    ` as LessonRow[];

    return res.status(200).json({
      ok: true,
      lessons: rows.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        description: lesson.description,
        subject: lesson.subject_area || lesson.course_title,
        courseTitle: lesson.course_title,
        videoUrl: safeLearningUrl(lesson.video_url),
        resourceUrl: safeLearningUrl(lesson.resource_url),
        sortOrder: lesson.sort_order
      }))
    });
  } catch {
    return res.status(503).json({ ok: false, error: 'Unable to load lessons' });
  }
}
