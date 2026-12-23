# Cleanest Classroom: setup
1. At console.firebase.google.com create a project, then add a Web app. Copy its values into config.js.
2. Authentication > Sign-in method: turn on Email/Password. Under Users, add each teacher with a temporary password (they can use "Forgot password" to set their own).
3. Create a Firestore database (production mode).
4. First admin: in Firestore add collection `teachers`, document ID = your User UID, with text fields name, advisory (may be empty), role = admin.
5. On a computer with Node.js, in this folder: `npm i -g firebase-tools`, `firebase login`, `firebase use --add`, `firebase deploy`.
6. Open the web address it prints. In Setup, add teachers and class periods.
7. On phones: browser menu > Add to Home Screen.

Times are Philippine time. Scoring closes 10 minutes after the period.

Not in this version: photos, offline scoring, reminders, late requests, substitutes, random 2-3 checks per day, editing or deleting periods (do that in the Firebase console).
