import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { neonConfig } from '@neondatabase/serverless';
import lessons from '../api/lessons.ts';
import classes from '../api/live-classes.ts';
import announcements from '../api/announcements.ts';
import enrollments from '../api/enrollments.ts';
import owner from '../api/owner.ts';
import profile from '../api/me.ts';
import { ensureAcademySchema } from '../api/_lib/schema.ts';

function response() {
  return {
    statusCode:200, headers:{},
    setHeader(name,value){this.headers[name]=value;},
    status(code){this.statusCode=code;return this;},
    json(body){this.body=body;return this;}
  };
}

test('private pilot: real SQL, enrolment, scoped access and a 100-student read burst', async (t)=>{
  const db=new PGlite();
  t.after(()=>db.close());
  const { publicKey,privateKey }=await generateKeyPair('ES256');
  const jwk={...await exportJWK(publicKey),kid:'pilot-test'};
  const jwks=createServer((_req,res)=>{
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({keys:[jwk]}));
  });
  jwks.listen(0,'127.0.0.1');
  await once(jwks,'listening');
  t.after(()=>jwks.close());
  const authUrl='http://127.0.0.1:'+jwks.address().port;
  process.env.NEON_AUTH_URL=authUrl;
  process.env.NEON_AUTH_ISSUER=authUrl;
  process.env.NEON_AUTH_AUDIENCE='pilot-tests';
  process.env.DATABASE_URL='postgresql://unused:unused@invalid.example/pilot';
  process.env.OWNER_EMAIL='owner@pilot.example';
  const original=neonConfig.fetchFunction;
  // Relay the Neon driver's parameterized queries to an isolated, disposable PostgreSQL instance.
  neonConfig.fetchFunction=async(_url,options)=>{
    const {query, params}=JSON.parse(options.body);
    try{
      const result=await db.query(query,params,{rowMode:'array'});
      return Response.json({rows:result.rows.map(row=>row.map(v=>v===null?null:typeof v==='boolean'?(v?'t':'f'):v instanceof Date?v.toISOString():String(v))),fields:result.fields.map(field=>({name:field.name,dataTypeID:field.dataTypeID})),rowCount:result.affectedRows??result.rows.length,command:'SELECT'});
    }catch(error){console.error(error);return Response.json({message:'Test database query failed'},{status:400});}
  };
  t.after(()=>{neonConfig.fetchFunction=original;});

  await db.exec('create schema neon_auth; create table neon_auth."user" (id text primary key,email text,name text,"emailVerified" boolean,"createdAt" timestamptz default now())');
  const sql=(parts,...params)=>db.query(parts.reduce((out,part,i)=>out+(i?'$'+i:'')+part,''),params).then(x=>x.rows);
  await ensureAcademySchema(sql);
  const [studentId,pendingId,unverifiedId,ownerId]=[randomUUID(),randomUUID(),randomUUID(),randomUUID()];
  const students=[studentId,...Array.from({length:99},()=>randomUUID())];
  const members=[
    ...students.map((id,index)=>[id,'student'+index+'@pilot.example',true,'student','approved']),
    [pendingId,'pending@pilot.example',true,'student','pending'],
    [unverifiedId,'unverified@pilot.example',false,'student','approved'],
    [ownerId,process.env.OWNER_EMAIL,true,'owner','approved']
  ];
  for(const [id,email,verified,role,status] of members){
    await sql`insert into neon_auth."user"(id,email,name,"emailVerified") values(${id},${email},${email},${verified})`;
    await sql`insert into public.user_profiles(id,email,role,approval_status) values(${id},${email},${role},${status})`;
  }
  const [freeId,approvalId,paidId]=[randomUUID(),randomUUID(),randomUUID()];
  for(const [id,accessType] of [[freeId,'free'],[approvalId,'approval_required'],[paidId,'paid']]){
    await sql`insert into public.courses(id,title,slug,status,access_type) values(${id},${accessType},${accessType},'published',${accessType})`;
    await sql`insert into public.lessons(course_id,title,status,video_url) values(${id},${accessType},'published','https://academy.example/video')`;
    await sql`insert into public.live_classes(course_id,title,starts_at,meeting_url) values(${id},${accessType},now() + interval '10 minutes','https://academy.example/meeting')`;
  }
  await sql`insert into public.announcements(title,body,audience,published) values('Students','Hello','students',true),('Tutors','Private','tutors',true)`;
  async function token(id){return new SignJWT({}).setProtectedHeader({alg:'ES256',kid:'pilot-test'}).setSubject(id).setIssuer(authUrl).setAudience('pilot-tests').setExpirationTime('5m').sign(privateKey);}
  const [student,pending,unverified,ownerToken]=await Promise.all([studentId,pendingId,unverifiedId,ownerId].map(token));
  async function call(handler,tokenValue,method='GET',body=undefined) {
    const res=response();
    await handler({method,headers:tokenValue?{authorization:'Bearer '+tokenValue}:{},body},res);
    return res;
  }

  for(const handler of [lessons,classes,announcements,enrollments]){
    assert.equal((await call(handler,null)).statusCode,401);
    assert.equal((await call(handler,pending)).statusCode,403);
    assert.equal((await call(handler,unverified)).statusCode,403);
  }
  const pendingProfile=await call(profile,pending);
  assert.equal(pendingProfile.body.profile.approved,false);
  const first=await call(lessons,student);
  assert.equal(first.statusCode,200);
  assert.equal(first.headers['Cache-Control'],'no-store');
  assert.deepEqual(first.body.lessons.map(x=>x.title),['free']);
  assert.deepEqual((await call(classes,student)).body.classes.map(x=>x.title),['free']);
  assert.deepEqual((await call(announcements,student)).body.announcements.map(x=>x.title),['Students']);
  assert.equal((await call(enrollments,student,'POST',{courseId:paidId})).statusCode,404);
  assert.equal((await call(owner,student)).statusCode,403);
  const requests=await Promise.all(Array.from({length:5},()=>call(enrollments,student,'POST',{courseId:approvalId})));
  assert.equal(requests.filter(x=>x.statusCode===201).length,1);
  assert.ok(requests.every(x=>x.body.status==='pending'));
  const listing=await call(owner,ownerToken);
  assert.equal(listing.statusCode,200);
  const requestId=listing.body.enrollments[0].id;
  assert.equal((await call(owner,ownerToken,'POST',{action:'review-enrollment',id:requestId,status:'approved'})).statusCode,200);
  assert.deepEqual((await call(enrollments,student)).body.enrollments,[{courseId:approvalId,status:'approved'}]);
  assert.deepEqual((await call(lessons,student)).body.lessons.map(x=>x.title).sort(),['approval_required','free']);
  assert.equal((await call(owner,ownerToken,'POST',{action:'create-lesson',courseId:freeId,title:'Draft from owner',resourceUrl:'https://academy.example/transcript'})).statusCode,201);
  assert.ok(!(await call(lessons,student)).body.lessons.find(x=>x.title==='Draft from owner'));

  const studentTokens=await Promise.all(students.map(token));
  const started=performance.now();
  const burst=await Promise.all(studentTokens.map(value=>call(lessons,value)));
  assert.ok(burst.every(r=>r.statusCode===200 && r.body.lessons.some(l=>l.title==='free') && !r.body.lessons.some(l=>l.title==='paid')));
  t.diagnostic('100 simultaneous authenticated lesson requests: '+Math.round(performance.now()-started)+' ms, isolated in-memory PostgreSQL, not deployed capacity.');
});
