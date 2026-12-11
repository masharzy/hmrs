# Firestore quota audit — 10 December 2026

The Spark plan allows 50,000 document reads a day. Each document a query returns
costs one read, whatever `limit()` says. An aggregation (`count()`) costs one read
per 1,000 matches. Below, **N** is the number of marks documents in one exam
(students × subjects, all classes) and **R** is the number of students in one class.

## Findings and fixes

| Rank | Path | Before (reads) | Change | After (reads) |
| --- | --- | --- | --- | --- |
| 1 | Marks grid autosave (`ResultEntryGrid` → `GET resource=marks&grade=`) | N + R + publications **after every autosave** (every ~0.9 s pause) | The save response returns GPA and rank. The server re-reads only the changed students' marks for the exam and one class summary document (`markSummaries/{examId}_{grade}`) | changed students' marks + 1 (e.g. 1 cell → about 12 reads) |
| 2 | Marks tab, choosing an exam | N (whole exam in `changeExam`) **plus** the grid's own load | Grid mode on the Marks tab no longer fetches the whole exam; Individual view and Exams tab still do | grid load only |
| 3 | `dashboard.data` for Marks with an exam selected | up to 3,000 marks on each forced refresh | Whole-exam marks sent only with `marks=1` (Individual view) | 0 in grid mode |
| 4 | Student/guardian results (`getPublishedStudentResults`) | per view: N for **every** published exam + class roster | Marks filtered to the student's class; class marks and roster cached 5 min per server instance, one load shared by concurrent requests | per class per instance, then 0 |
| 5 | Overview (principal, staff manager) | every attendance row of the day | Two `count()` aggregations | 2 |
| 6 | Overview and Attendance (teachers) | every attendance row of the day, filtered in memory | Query filtered to the teacher's grades | own classes only |
| 7 | Accounts tab, PIN reset list (`GET /api/account-reset`) | every user document (≤1,200) on each visit | Loaded only when the search box or account list is used | 0 unless used |
| 8 | Public home data (`/api/public`), on every page view, bot and refresh | notices + routines + staff + 1, `no-store` | `s-maxage=60, stale-while-revalidate=300` on Vercel's CDN; failures are not cached | about one load a minute per region |

Grade filters use `in [9, "9"]` so documents with a legacy string grade still match.
All new filters are equality or `in` on single fields, so no composite index is needed.

## Behaviour changes to know

- GPA and rank in the marks grid update with each autosave, from the save response.
- `markSummaries` holds per-student totals, GPA, pass state and roll for ranking; no
  marks or names. Opening the grid rebuilds it from the class's marks, so changes made
  elsewhere (student edits, subject changes, imports) are picked up on the next open.
  Saves only update the changed students' entries (`merge`), so two teachers saving
  different students at once do not overwrite each other.
- Home page notices, routines, photos and teachers can take up to one minute to
  show a change.
- Class highs and rank on a student's result page can be up to 5 minutes old on a
  warm server. Published marks are locked, so only unpublished classmates' marks can
  change in that time.

## Left as is

- `actorFrom` reads the user document on every authorised request. It keeps account
  lockout and deactivation immediate; one read per request.
- Exams tab, `result.summary` and `result.audit` read the roster and the whole exam.
  They are principal-only and occasional.
- `staff.accounts` reads all staff on each page or search; staff counts are small.

## Verifying

Firebase Console → Firestore → Usage shows reads by hour. Compare a marks-entry
session before and after deploying: reads should no longer climb with each pause
in typing.

## Follow-up, 11 December 2026: measured with Query insights

The quota still ran out on 10 December (50K reads, peak about 12.5K an hour at
20:00 Dhaka time, while teachers entered marks). Query insights for the last day,
after the first fixes were live (186 students, about 173 marks per exam):

| Query | Runs | Reads | Source |
| --- | --- | --- | --- |
| `marks WHERE examId AND grade IN` | 125 | 11,629 | Marks grid opening a class |
| `marks WHERE examId` | 46 | 7,945 | Exams tab / Individual view / result checks (whole exam) |
| `marks WHERE examId AND studentId IN` | 1,094 | 6,234 | GPA refresh after each autosave |
| `students WHERE grade = ?` | 124 | 5,076 | Marks grid roster |
| other student lists | ~50 | ~8,000 | Dashboard sections |
| document reads (not listed by Query insights) | | ~8,600 | per request: user, exam, publications, students, summary |

So the first fix cut each autosave from a whole-exam read to about 11 reads, but
1,094 autosaves and 125 class openings in one evening still added up.

Second round:

- A save now reads one summary document for the class, which also holds each
  student's scores. The changed student's marks are only queried if the summary
  was not built yet. Per autosave: about 5 reads (user, exam, publication,
  student, summary) instead of about 11.
- Class sheets are cached in the browser for 5 minutes, so switching tabs or
  going back to a class does not re-read it. Saves update the cached copy.
- Whole-exam marks (Exams tab, Individual view) are cached in the browser for
  5 minutes, and updated or dropped when marks are saved.

Another teacher's changes can take up to 5 minutes to show in an open sheet.

## Architecture fix, 11 December 2026: conditional reads (ETag style)

Root cause of all of the above: nothing told the browser whether data had changed,
so every screen, reload, class switch and save re-read students and marks.

**How it works now**

- `dataVersions/{key}` documents hold a random token per slice of data: `students`,
  `exams`, `marks` (broad), `admissions`, `ledger`, `notices`, `routines`,
  `settings`, `users`, `staff`, `publications`, `att~{date}`, `mx~{examId}`
  (whole exam's marks), `mc~{examId}~{grade}` (one class's marks), `pub~{examId}`.
  Keys and dependencies are in `lib/data-version-keys.js`.
- Every successful write changes the tokens of what it touched: the portal POST
  wrapper (`actionKeys`) and `withVersionBump` on the other write routes. Actions
  that are not listed invalidate broadly, so a forgotten case costs reads, not
  correctness. Logins do not bump versions (they only touch credential fields).
- The browser keeps dashboard sections, marks sheets and whole-exam marks in
  IndexedDB (`lib/client-cache.js`) with the tokens they were built from, per user,
  cleared on sign-out. It sends the tokens back; when they match, the server
  answers `notModified` after reading only the version documents.
- The actor's permissions and the deployed build are part of the tokens, so a
  role change or a new deployment refetches.
- Own frequent writes (marks autosave, attendance) send the tokens they hold; if
  nobody else changed that slice meanwhile, the server returns the new tokens and
  the browser keeps its (already updated) copy.
- Safety nets: data confirmed in the last minute is used without asking; anything
  older than 30 minutes is fetched again in full.
- An individual result publish checks only that student's marks and no longer
  reloads the whole section. The site header checks identity once per 10 minutes
  per tab.

**Cost now**

| Action | Reads |
| --- | --- |
| Open a section or class with nothing changed | 1 (user) + 2–5 (versions) |
| Same, after another user changed it | as before, once |
| Marks autosave | about 6 (user, exam, publication, student, summary, version check) |
| Individual publish check | 1 exam + 1 student + that student's marks |

## Autosave redesign, 11 December 2026

**Before:** a request after every 0.9 s pause (1,094 on 10 December), each reading
the user, the exam, each student's document, each student's publication record,
the class summary and a version document; the summary was updated in a second step.

**Now:**

- *Browser.* Typed marks show at once. They are sent together once typing pauses
  for 2 s, and at least every 8 s while typing goes on, and right away when the
  page is hidden. Unsaved marks are kept in IndexedDB, so a reload or a closed
  app does not lose them; they are sent when the class is opened again.
- *Server.* `lib/marks-save.js` saves one class in one Firestore transaction. It
  reads the exam, the class summary and three version documents (5 reads plus the
  signed-in user), however many cells are sent. The summary holds each student's
  subject fields, scores and publication record, recorded with the student and
  publication versions it was built from; while those match, it validates
  permissions, subjects and publication locks without reading student documents.
  If they changed, the changed students' documents, publications and marks are read
  and their summary entries rebuilt.
- Marks, the summary entries and the class/exam version tokens commit together, so
  the summary cannot drift from the marks and concurrent saves to one class are
  serialised. GPA and rank come back in the response.
- Tested against an in-memory Firestore (`tests/marks-save-20261211.test.js`):
  read counts, publication locks, teacher permissions, stale summaries, bad input.

Estimated for 10 December's workload: about 250–350 requests instead of 1,094,
at 6 reads each: about 2,000 reads instead of about 12,000.

## Autosave: one write per change, 11 December 2026 (supersedes the section above)

Rule: **each changed cell is one Firestore write, and nothing else is written.**

1. A typed cell is stored in IndexedDB at once (survives reloads and closed apps).
2. Pending cells are sent together after a 2 s pause (at most every 8 s while typing,
   and when the page is hidden) as `marks.save`.
3. The server checks the Firebase ID token (no Firestore read) and the signed edit
   ticket that came with the class sheet (`lib/marks-ticket.js`): exam, class, the
   account's permissions and each editable student's subject fields, with locked
   (published) students left out. It reads one document, `dataVersions/gate`, whose
   tokens change when accounts, students, exams or this exam's publications change.
   A changed gate or an expired ticket (15 min) answers `ticket-stale`; the browser
   fetches a new ticket and retries, the marks staying in IndexedDB meanwhile.
4. It writes the marks documents (`updatedBy`, `updatedAt`). No audit document, no
   summary, no version token.

GPA, rank and other teachers' changes come from the sheet sync: `marks` with
`since` reads only marks of that exam and class updated since the last sync,
updates the class summary from them and renews the ticket. The grid syncs when a
class is opened and 15 s after typing stops. Sections that show a whole exam's
marks ask "anything changed since?" with a one-document query.

**Firestore indexes needed** (in `firestore.indexes.json`): `marks` on
`examId, grade, updatedAt` and on `examId, updatedAt`. Until they exist, those
queries fail and the app falls back to full loads (correct, but more reads).
Deploy with `firebase deploy --only firestore:indexes` or create them in the console.

| Action | Reads | Writes |
| --- | --- | --- |
| Autosave request (any number of cells) | 1 | 1 per cell |
| Open a class / sync, nothing changed | user + 5 versions + exam + gate + summary + 1 | 0 |
| Same, with changes | the above + changed marks | 1 (summary) |

## Slowness, 11 December 2026

Measured on hmrshs.vercel.app from Bangladesh:

- `x-vercel-id: bom1::iad1` — requests enter at Mumbai but the functions run in
  **Washington DC (iad1)**, while Firestore is in **Singapore (asia-southeast1)**.
  Every Firestore call crossed the Pacific (~200+ ms), several per request.
- `/api/public` took **10–11 s** and returned `setupRequired`: the daily read quota
  was exhausted, and the Firestore client retries quota errors for ~10 s before
  failing. Failures were not cached, so every page view waited.

Fixes:

- `vercel.json`: functions run in `sin1` (Singapore), next to Firestore and close
  to Bangladesh.
- `/api/public`: CDN keeps the last good copy for up to a day
  (`stale-while-revalidate=86400`); failures are 503 and not cached, so the CDN
  keeps serving the last good copy; each Firestore call gives up after 4 s.
- `/api/portal` GET answers within 8 s (503) instead of waiting on retries; the
  dashboard keeps showing its cached data.
- Reads skip the token-revocation round trip (`verifyIdToken(token, false)` for
  GET); the user document read still rejects deactivated accounts. Writes keep it.

## Realtime, 11 December 2026

- All version tokens are now fields of one document, `dataVersions/feed`
  (`{v: {key: token}}`). A version check is 1 read; a change is 1 write. The
  per-key documents and the separate gate document are gone (the marks edit
  ticket checks the feed's `users`, `students`, `exams` and `pub~{examId}` tokens).
- Browsers listen to that one document (`lib/realtime-feed.js`): 1 read when they
  start, 1 per change. When a token behind the open section changes, the section
  revalidates at once; other cached sections revalidate when opened. Returning to
  the tab also revalidates.
- Attendance: when only that date's attendance changed, the server sends just the
  records updated since the browser's last sync (index `attendance: date, updatedAt`).
- Marks sheets: principal / assistant principal / staff manager accounts listen to
  the class's marks directly and see other teachers' entries as they are saved.
  Teachers' sheets renew when students, exams or publications change.
- `firestore.rules`: signed-in users may read `dataVersions/feed`; leadership
  accounts may read `marks`; everything else stays closed to browsers.
