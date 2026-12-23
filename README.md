# LRNHS Cleanest Classroom — School management upgrade (v3)

GitHub Pages hosts the existing Firebase web application. Existing Firebase project, authentication accounts, teacher profiles, scores, and schedules are preserved. No production data migration is performed automatically.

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

## Score, preview and results

The scoring form remains seven ratings, with N/A only for the final two. A schedule authorizes scoring from its start through the existing ten-minute grace window. If windows overlap, teachers choose the class. Firestore validates the assigned teacher, section, active school year, the Philippine date/time, rating values and immutable score ID; teacher-owned drafts never activate scoring. Annual advisory exclusion is fixed on the approved schedule, so later profile changes do not change past scores. When moving to a new school year, old schedules remain stored but no longer authorize scores. **Preview** is admin-only in the interface and simulates the real scoring form without making any score write. **Results** lets an administrator select the school year and week, including legacy records. Legacy ranking coverage continues to depend on the current advisory fields, as in v2; annual coverage uses the snapshot. Historical score and section labels remain in stored records.

## Deploy safely to existing Firebase + GitHub Pages

- Do not replace `config.js` or create another Firebase project. Save the current production rules before modifying.
- Review the branch; run local tests. Publish the reviewed `firestore.rules` to the existing Firestore Console first, then merge the branch into main. GitHub Pages does not publish Firebase rules.
- With no active year configured, the old schedule/score schema remains accepted. Keep legacy mode until real sections and class period settings are configured. Activation is a deliberate cutover, not an automatic migration. No old database records need to be deleted.
- After deployment, check admin login, preview, section editing, a verified test teacher signup, pending account and timetable approval, and real assigned scoring within an authorized window. Do not distribute to staff until the live checks pass.
- Rollback BEFORE activation: revert UI and restore prior Firestore rules if no newly approved annual schedule exists (keep new rules if unsure). AFTER activation, do not restore old rules: they ignore school-year isolation. Keep the new rules and plan any migration/rollback first.

## Tests (local only)

Node 24+ and Java 25+ for the pinned Firebase CLI. Never point tests at the live Firebase project.

```sh
npm ci
npm test
npm run test:emulator
```

Or run `npm run test:rules` against a running local Firestore emulator by setting FIRESTORE_EMULATOR_HOST. Uses disposable project `demo-cleanest-classroom`. Positive score tests are weekday/time sensitive. DOM tests use mocked Firebase, actual Firestore access rules are tested with the emulator. Live browser/account workflow still requires the owner's validation.

Vendored SheetJS CE 0.20.3 (Apache-2.0) is loaded only when an Excel file is imported, from `vendor/xlsx.js`. Source: https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs. SHA-256: 1a0fb062ee9781b13f6687371b202aaefc53b6ce55b530c027e01f9c087b77db. License: `vendor/SHEETJS-LICENSE.txt`.

No photos, offline scoring, reminders, substitute scheduling, random checks, or production data export are added by this release.
