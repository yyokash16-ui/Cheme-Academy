# ChemE Academy

An installable, mobile-first academy for diploma chemical engineering students. The pilot keeps the existing React/TypeScript app, Vercel functions and Neon Auth/Postgres integration. It does not accept payments.

## Run and test

Use Node 22.18+ (Node 24 is supported).

    npm ci
    npm test
    npm run build
    npm run dev

A build without academy authentication settings operates as a clearly labelled preview. It cannot sign students in or show protected material. The integration test uses real PostgreSQL queries in an isolated in-memory database, signed test sessions, and 100 simultaneous authenticated lesson requests. That does not establish production capacity.

## Install from your pilot link

1. Open the HTTPS pilot link supplied by the academy owner. You can use the site without installing it.
2. On Android or desktop, use **Install** in the site header or the browser’s **Install app / Add to Home screen** menu. On iPhone, open the link in Safari, tap **Share**, then **Add to Home Screen**.
3. Create an account, verify your email, then sign in. The owner must approve the account before lessons and class links become available. Some courses require separate approval.
4. After installation, the academy opens from the home screen. Sign-in, class links and lessons need an internet connection. Only static fallback files are cached; no account data, course links or reset URLs are stored for offline use.

## Deploy the pilot without touching production

1. Use the pilot branch of this same GitHub repository with a separate Vercel Preview deployment and dedicated Neon pilot database/Auth endpoint. Do not give Preview the production connection string. The owner login must be a verified pilot account.
2. Configure these Vercel Preview variables using the pilot values. See .env.example for local names.
   - **VITE_NEON_AUTH_URL**: browser-facing Neon Auth URL. Use no secrets.
   - **NEON_AUTH_URL**: identical URL, on the server. It determines the signing keys for sessions.
   - **NEON_AUTH_ISSUER**, **NEON_AUTH_AUDIENCE**: optional; set these to the exact configured claims when enabled by the provider. Do not guess claim values.
   - **DATABASE_URL**: pilot Neon Postgres connection string. Server only.
   - **OWNER_EMAIL**: the verified pilot owner account. Server only.
3. Add the pilot HTTPS origin to Neon Auth’s trusted origins for sign-in and password resets. Use a stable branch URL/domain. Ensure students can reach the login page without needing Vercel team membership. The public shell and course catalogue must not contain confidential information. Protection of class, video and resource links is enforced by academy roles; private hosting or video-provider permissions still need to be set separately.
4. Check /api/health, then run the release checks below. Never share a Vercel protection-bypass token with students. An inaccessible Preview link is not a student install link.
5. Share the link with a small trial group first. If the first group passes, onboard the rest in batches up to the planned 100. Restrict the meeting or video provider to intended students when possible; an approved learner can otherwise copy an external link. Check the provider’s class attendance limit separately.

## Owner workflow

- Sign in with the configured, verified owner account. Open **Accounts & access** to approve student accounts (or pause access), and **Course requests** for courses that need separate approval.
- Use **Content management** to create courses, recorded lessons, class schedules and announcements. A course, lesson or notice starts as a draft. A live class is published immediately when saved. Review titles and links before publishing.
- **Free** courses are visible to approved academy students; **course approval required** courses need a reviewed request. Courses marked **paid** are not available to students in this pilot. The app never treats a registration, access approval or enrolment request as payment.
- Provide captions and a transcript or equivalent resource with videos. Use descriptive resource titles. Staff should verify accessibility of linked documents and classroom tools as well as this app.

## Release checks

- Open the pilot URL on a real Android device, iPhone (Safari), and desktop; install and reopen it, verify update behaviour, and confirm the offline retry page.
- With synthetic pilot accounts, confirm email verification, password reset, pending access, approval, suspended access, approved student course requests, staff/owner separation and correct audience visibility. Verify a student cannot see another account’s requests or a paid course link. Check an upcoming class and one already in progress.
- Validate account registration and attendance rights with the roster. Do not load real student data into a test database. Set an appropriate privacy notice, retention policy, backups, support contact, and approval process before sending the link.
- Test the staging plan and database quota for expected activity. Run a representative 100-user rehearsal only on a controlled pilot environment with synthetic accounts, and record error rate/latency and host/provider limits. Local results do not certify Vercel, Neon, live classroom or video capacity.
- Roll back via Vercel to the previous pilot deployment if needed. Do not promote the pilot branch into production without reviewing configuration and access changes.
