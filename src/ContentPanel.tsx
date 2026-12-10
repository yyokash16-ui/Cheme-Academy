import { useState } from 'react';
import type { FormEvent } from 'react';

type Mode = 'course' | 'lesson' | 'class' | 'announcement';
type Props = {courses: {id:string;title:string;status:string}[]; save: (body:Record<string,unknown>)=>Promise<boolean>};

export function ContentPanel({courses,save}:Props) {
  const [mode,setMode]=useState<Mode>('course');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [feedback,setFeedback]=useState('');
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget;
    const fields=new FormData(form);
    const val=(name:string)=>String(fields.get(name)||'').trim();
    const body:Record<string,unknown>={action:'create-'+mode,title:val('title'),description:val('description')};
    if(mode==='course')Object.assign(body,{status:'draft',subject:val('subject'),level:val('level'),access:val('access')});
    if(mode==='lesson')Object.assign(body,{courseId:val('courseId'),videoUrl:val('video'),resourceUrl:val('resource')});
    if(mode==='announcement')Object.assign(body,{body:val('description'),audience:val('audience'),published:false});
    if(mode==='class'){
      const startsAt=val('startsAt')+'+05:30';
      if(new Date(startsAt).getTime()<=Date.now()){setError('Choose a future class time in IST.');return;}
      Object.assign(body,{startsAt,duration:Number(val('duration')),meetingUrl:val('meeting')});
    }
    setBusy(true);setError('');setFeedback('');
    try {
      if(await save(body)){
        form.reset();setFeedback(mode==='class'?'Class published to the student schedule.':'Draft saved. Open its management page when you’re ready to publish.');
      } else setError('The item was not saved. Check the message above and try again.');
    } finally {setBusy(false);}
  }
  return <section className="panel pilot-status"><h2>Add academy content</h2>
    <label>Content type<select value={mode} onChange={e=>{setMode(e.target.value as Mode);setError('');setFeedback('');}} disabled={busy}>
      <option value="course">Course</option><option value="lesson">Recorded lesson</option><option value="class">Live class</option><option value="announcement">Announcement</option>
    </select></label>
    <form key={mode} onSubmit={submit} className="modal-form">
      <label>Title<input name="title" maxLength={160} required/></label>
      <label>{mode==='announcement'?'Announcement text':'Description'}<textarea name="description" maxLength={4000} required={mode==='announcement'}/></label>
      {mode==='course'&&<><label>Subject<input name="subject" defaultValue="Chemical Engineering" maxLength={120}/></label><label>Level<input name="level" defaultValue="Diploma" maxLength={80}/></label><label>Access<select name="access"><option value="approval_required">Course approval required</option><option value="free">All approved academy members</option><option value="paid">Not offered in this pilot</option></select></label></>}
      {mode==='lesson'&&<><label>Course<select name="courseId" required defaultValue=""><option value="">Choose a course</option>{courses.filter(c=>c.status!=='archived').map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label><p>Provide a video or resource link. Include captions or a transcript for videos.</p><label>Video URL<input name="video" type="url" maxLength={2048}/></label><label>Resource or transcript URL<input name="resource" type="url" maxLength={2048}/></label></>}
      {mode==='class'&&<><label>Start date and time (IST)<input name="startsAt" type="datetime-local" required/></label><label>Duration in minutes<input name="duration" type="number" min={5} max={240} required defaultValue={60}/></label><label>Meeting URL<input name="meeting" type="url" maxLength={2048}/></label><p>Saving publishes this class to approved academy members. Check your meeting provider’s attendance limit.</p></>}
      {mode==='announcement'&&<label>Audience<select name="audience"><option value="all">All approved members</option><option value="students">Students</option><option value="tutors">Tutors</option></select></label>}
      {error&&<p className="form-error" role="alert">{error}</p>}
      {feedback&&<p role="status">{feedback}</p>}
      <button className="btn btn-primary" disabled={busy}>{busy?'Saving…':mode==='class'?'Publish live class':'Save draft'}</button>
    </form>
  </section>;
}
