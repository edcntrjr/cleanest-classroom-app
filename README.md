# Cleanest Classroom

LRNHS classroom cleanliness scoring, hosted on GitHub Pages with Firebase Auth and Firestore. Existing project and user records are retained.

## Teacher timetable

1. Sign in, open **My Schedule**, select a section, click the day/time cells. Clicking the same section in a filled cell removes it; selecting another section replaces it.
2. The displayed periods are examples, not the school's confirmed timetable. Add custom time rows as needed. All times are Philippine time. Overlapping periods for the same teacher are rejected.
3. Submit the complete proposed weekly timetable. The admin can see pending requests. A teacher can revise their own proposal, but cannot edit the active schedule or approve the proposal.
4. After approval the new recurring schedule begins the next Monday at midnight PHT. Previously active periods remain valid until that boundary. If you submit an empty timetable and the admin approves, all periods end at the boundary.
5. The Score tab shows classes within the period plus the ten-minute grace window. If two windows overlap, choose which class to score. An assigned adviser’s own advisory scores remain excluded from rankings.

## Administrator

- Create Auth accounts in Firebase Authentication (Email/Password). In **Setup**, enter the user's full UID, name and advisory section. This retains any existing admin role.
- **Schedules** shows teacher requests, current and next-week periods, teacher/section filters, and warnings about overlapping classroom assignments across teachers. Review the entire proposed timetable, then approve it for the next Monday. Admins may enter a proposal on behalf of a teacher.
- Approval is transactional and rejects stale requests. Old schedule records are expired rather than deleted, except unpublished future versions being replaced. Existing unversioned schedules continue to work until replaced by approval.
- **Results** retains weekly classroom averages and coverage qualification.
- Edit `sections.js` with actual school sections before rollout. The current list is the original placeholder list.

## Deployment to the existing project

Do NOT create a Firebase project or replace `config.js`. GitHub Pages is already configured on main. **Publishing a GitHub commit does not deploy Firestore Rules.**

1. Review this branch and run the tests below. Save the currently published Firebase rules as a rollback copy.
2. In the existing Firebase Console → Firestore → Rules, paste the reviewed `firestore.rules` and publish. Rules are backward compatible with old unversioned schedules; do not enable unrestricted access.
3. Merge the reviewed branch into main, wait for GitHub Pages, then reload the site.
4. Verify an administrator and a non-admin test account, submit a draft, confirm the admin sees it, and approve a future test timetable. Ensure the teacher cannot change active schedules, and only a valid assigned score succeeds.
5. Do not share with staff until smoke testing passes. To roll back BEFORE any approval, revert the UI commit and restore the original published rules. AFTER approvals, do not restore old rules without a migration plan: the old rules ignore activeFrom/activeUntil, so they could permit scoring inactive periods. Keep the new rules, stop approvals, and restore UI only after checking active schedule compatibility.

## Testing (local only — never use the real Firebase project)

Node 24+ and Java 25+ are needed for the current Firebase CLI emulator.

```sh
npm install
npm test
npm run test:emulator
```

Or run `npm run test:rules` with FIRESTORE_EMULATOR_HOST set to a local Firestore emulator. The rules test uses the fictional project `demo-cleanest-classroom`, and seeds disposable data. Run during a weekday in Philippine time to exercise the positive scoring test. The UI test is a mocked DOM integration test, not a live browser test.

The rules keep active schedules admin-only and permit teacher-owned pending requests with a bounded list; individual draft entries are untrusted and fully validated by the admin app before activation. Ratings must have seven integer values, match the assigned teacher/section, use the correct date/slot ID and server timestamp, and satisfy the server's Philippine-time window. Submitted scores cannot be changed or deleted from the application.

No photos, offline scoring, reminders, substitutes or random checks are added by this upgrade.
