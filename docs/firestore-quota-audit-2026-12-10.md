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
