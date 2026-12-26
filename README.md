# LRNHS Cleanest Classroom — Teacher Account Management (v3.3)

GitHub Pages hosts the existing Firebase web application. Existing Firebase project, authentication accounts, teacher profiles, scores, and schedules are preserved. No production data migration is performed automatically.

## Install the mobile app (PWA)

Open https://edcntrjr.github.io/cleanest-classroom-app/ on the device. Use **Install app** if offered; otherwise follow the built-in instructions:
- Android: Chrome menu → Install app / Add to Home screen.
- iPhone or iPad: Safari → Share → Add to Home Screen; enable Open as Web App if offered.
- Desktop: supported browser's install action.

Use your existing credentials; the installed app uses the same Firebase project, rules and records. No Play Store or App Store account is needed. A network connection is required; the service worker caches only a public offline notice and never caches authenticated content, Firebase requests, or score data. The connection indicator reflects device-reported network status, not a guarantee that Firebase is reachable. New save actions are blocked when the browser reports being offline; a previously started request may still finish after reconnecting. Check its result before retrying. No offline scoring mode is supported.

Updates are served from the existing site; the worker does not force-reload open forms. Close and reopen the app when convenient to pick up the latest deployment. The original app icons are retained. The v3.3 teacher account controls require the matching Firestore rules; publish those before merging the upgrade.

### Release smoke test

After GitHub Pages deploys, install from Android Chrome and iOS Safari on actual devices, open from their home screens, and sign in using separate admin and teacher accounts. Check schedule grid scrolling, scoring preview, teacher role restrictions, logging out, offline notice, reconnecting and reopening. Do not submit real test scores in a production scoring period. Run `npm test` for app, model, DOM and PWA tests; run the Firestore rules suite before deploying v3.3.

## Teacher account management (v3.3)

Go to **School setup → Teacher accounts**. Search by name, email or Firebase UID; filter Active, Pending approval, Deactivated, Archived or All. Existing profiles with no account status field are active by default; their existing role and registration approval state are not changed.

- **Deactivate**: confirmed administrator action that immediately blocks application access (including new schedule requests and scoring on an already signed-in account). The account remains in Authentication; its own profile stays readable so it can see the access-paused screen and log out.
- **Archive**: blocks access and hides the profile from the default list. Find it using the Archived filter. It preserves the UID, name, advisory, all schedule and score records, and original role.
- **Reactivate / Restore**: restores that same profile's app access. A previously pending teacher still needs approval. If you disabled the actual login in the Firebase console, re-enable it there separately.
- **Send password-reset email**: confirms the saved email and sends a Firebase password reset request. Verify it matches the teacher's sign-in email. This does not reveal their password, change their login email, or guarantee delivery; email enumeration protection may suppress errors for nonregistered email addresses.
- **Permanent removal**: archived account details link to the existing project's Firebase Authentication console. Only a trusted project admin may disable or permanently delete the actual login there. Confirm the exact UID and verify it is unused before deletion; keep the archived Firestore profile. There is no Admin SDK or privileged secret in this static website. No backend, billing upgrade, or additional Firebase project is required for the implemented features.

Account state changes record the last administrator UID and server timestamp; client-side deletion of teacher profiles and changes to administrator access are denied. Account-status controls remain unavailable until the server confirms the new rules via a read-only capability probe; no marker document needs to be created. An open signed-in teacher screen observes its own profile for access changes, and Firestore checks active status independently on every protected operation. A newly created authentication UID would still need admin approval before scoring.

### Timetables and results when teachers leave

Deactivation and archiving do **not** automatically change approved timetables or recalculate historical results. Review future periods promptly under **Schedules**. To retire an inactive teacher's timetable, choose **Edit / submit timetable → Clear draft → Submit schedule for approval**, then approve the empty timetable; it takes effect next Monday in Philippine time. Assign coverage to another authorized teacher as needed. The existing week remains unchanged; unscored scheduled periods can still affect completeness until replacement schedules take effect. Locked teachers cannot receive new approved periods or be imported into a timetable while locked. Restore accounts only after reviewing their assignments; old approved periods are not automatically recreated if retired.

### v3.3 deployment gate

1. Back up the current deployed rules. Publish the matching v3.3 `firestore.rules` to the existing Firebase project before merging this branch to GitHub Pages.
2. Verify a known active administrator can enter Teacher accounts. Test using a separate test teacher profile; deactivate, try an already-open teacher session and new login, check that schedules and scoring are denied, archive, restore, then check active access and existing results. Do not use a real scoring submission in production to test security.
3. The older v3.2/v3.1 rules lack status checks. **Do not roll back to older rules after creating an inactive or archived account**; that would restore their database permissions. Keep v3.3 rules even if the UI needs a rollback, and use a reviewed forward fix for any rules problem.

## Administrator setup (one-time, then yearly)

1. Sign in as your existing admin. Open **School setup → Sections**. Add grade and section names, or import Excel/CSV (headers `Grade,Section`). Names are editable; records have stable document IDs. Archive unused sections, restore if needed. The existing sample list is used only in legacy mode.
2. **Class periods:** set your actual time rows in 24-hour Philippine time. Default sample periods are editable; existing teacher schedules are not changed.
3. **School years:** create a consecutive school year such as `2026-2027`. Activate it only when ready. An explicit confirmation warns that the previous active schedules stop authorizing new scores. Previous scores and schedules remain available as legacy/history. The year cannot be moved backwards in the app. Master sections and teacher accounts automatically carry forward.
4. **Teacher accounts:** teachers self-register, receive an email verification link, sign back in and submit their name and requested advisory. They may submit a timetable while pending. Verify the teacher manually before approving their profile. Existing Firebase Authentication accounts can be profiled by full UID. For each active year, set a teacher's advisory (or explicitly choose No advisory section) before their timetable is approved.
5. Review **Schedules**, approve teacher proposals, or use bulk import below. New/changed timetables activate on the following Monday, Philippine time. A teacher can copy their previous year's timetable as a draft; unavailable sections must be remapped or omitted on confirmation. Archived/renamed sections do not modify already approved periods; submit a replacement timetable when needed.

## Teacher self-service

From the login page, choose **Create teacher account**. Enter a school email and a strong private password. Request the verification email, follow the link, log out and log back in. Submit profile and set timetable. Pending teachers can view and submit only their own timetable, not score or approve their account. Admin approval is required separately for account and timetable. Existing pre-created accounts retain their roles and do not have to re-register.

## Bulk schedule import

Open **School setup → Import schedules**. Upload .xlsx (first worksheet), CSV, TSV, or paste a selection from Excel. A downloadable CSV template is included.

| Teacher | Section | Day | Start | End |
| --- | --- | --- | --- | --- |
| teacher@example.com | Grade 8 – Onyx | Monday | 07:30 | 08:30 |

Teacher is matched to the registered profile's saved email or full UID; section can be a unique plain name, full grade-and-name, or stable section ID. Accepts weekdays, 24-hour time, AM/PM and Excel numeric times. Import does NOT create Firebase Authentication credentials. Unknown or ambiguous records, overlapping teacher periods, archived sections and malformed input block saving. Preview shows proposed replacement timetables for each listed teacher; unlisted teachers are unaffected. Up to 200 teachers/2,000 rows and 50 slots per teacher.

**Save pending requests** writes all proposals atomically to Firestore after verifying no request changed since the preview. **Save & approve** additionally approves each eligible teacher's schedule for next Monday, reports any left pending, and is disabled if the preview finds overlapping classroom assignments. An administrator may still review conflicts individually. Approval is transactional per teacher, not batch-atomic across teachers. All imports remain restricted to admins.

## Scoring rubric management (v3.1)

Open **School setup → Scoring rubrics**. Edit the rubric title, add, reorder or remove 1–12 criteria, set the maximum points (1–10), relative weights (1–100), and whether each criterion permits N/A. In Rating descriptions, customize the numeric labels shared among criteria. Save the draft to Firebase, preview it with the same scoring form teachers will see, or publish a new version. The draft is not used for actual scoring until published and effective.

The original seven-criterion, equal-weight five-point rubric stays active until a custom version takes effect. Publishing creates an immutable version, with automatic activation at the next Monday midnight in Philippine time, so a scoring week uses a consistent rubric. Republishing before that boundary replaces the scheduled version, not the active one. Existing annual rollover copies the published active and scheduled rubric pointers into the new school year; saved unpublished drafts do not automatically carry over. The admin may customize the copied rubric. Teachers cannot edit or publish rubrics.

For a submitted evaluation, the percentage is the weighted mean of each rated value divided by its criterion's maximum, multiplied by 100. N/A contributes neither points nor weight; at least one criterion must be rated. Weight is relative, not a prescribed percentage; equal weights treat criteria equally. For legacy equal five-point criteria, the original calculation is retained exactly.

## Score, preview and results

The form uses the active rubric automatically. A schedule authorizes scoring from its start through the existing ten-minute grace window. If windows overlap, teachers choose the class. Firestore validates the assigned teacher, section, active school year and rubric version, Philippine date/time, rating values and immutable score ID; teacher-owned drafts never activate scoring. Annual advisory exclusion is fixed on the approved schedule. **Preview** is admin-only and uses the active form without writing scores; the rubric editor also previews its unsaved draft. **Results** calculates historical scores using the immutable rubric ID stored with each submission. Pre-v3.1 scores without rubric IDs use the original built-in rubric. If a referenced historical rubric is missing, results show an error rather than silently recomputing with a different version. Legacy ranking coverage continues to depend on the current advisory fields, as in v2; annual coverage uses the snapshot. Historical score and section labels remain in stored records.

## Deploy safely to existing Firebase + GitHub Pages

- Do not replace `config.js` or create another Firebase project. Save the current production rules before modifying.
- Review the branch; run local tests. Publish the reviewed `firestore.rules` to the existing Firestore Console first, then merge the branch into main. GitHub Pages does not publish Firebase rules.
- With no active year configured, the old schedule/score schema remains accepted. Keep legacy mode until real sections and class period settings are configured. Activation is a deliberate cutover, not an automatic migration. No old database records need to be deleted.
- After deployment, check admin login, rubric editor, saved draft and non-writing preview, section editing, a verified test teacher signup, pending account and timetable approval, and real assigned scoring within an authorized window. Do not distribute to staff until the live checks pass.
- Before rollback, check whether any custom rubric has been published. Do not restore v3.0 rules or scoring code after custom rubric activation: they cannot validate or calculate new-format scores. Preserve immutable rubric records and use a reviewed forward fix or migration. School-year rollback BEFORE activation: revert UI and restore prior Firestore rules if no newly approved annual schedule exists (keep new rules if unsure). AFTER activation, do not restore old rules: they ignore school-year isolation. Keep the new rules and plan any migration/rollback first.

## Tests (local only)

Node 24+ and Java 25+ for the pinned Firebase CLI. Never point tests at the live Firebase project.

```sh
npm ci
npm test
npm run test:emulator
```

Or run `npm run test:rules` against a running local Firestore emulator by setting FIRESTORE_EMULATOR_HOST. Uses disposable project `demo-cleanest-classroom`. Positive score tests using actual server time are weekday/time sensitive and skip on weekends. The additional rubric-clock test runs the exact scoring validator in a disposable test-only rules harness with explicit weekday timestamps, covering both sides of the Monday transition and maximum-size rubrics. These test routes are not present in production rules. DOM tests use mocked Firebase, actual Firestore access rules are tested with the emulator. Live browser/account workflow still requires the owner's validation.

Vendored SheetJS CE 0.20.3 (Apache-2.0) is loaded only when an Excel file is imported, from `vendor/xlsx.js`. Source: https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs. SHA-256: 1a0fb062ee9781b13f6687371b202aaefc53b6ce55b530c027e01f9c087b77db. License: `vendor/SHEETJS-LICENSE.txt`.

No photos, offline scoring, reminders, substitute scheduling, random checks, or production data export are added by this release.
