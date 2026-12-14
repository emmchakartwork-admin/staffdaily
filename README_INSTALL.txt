STAFFDAILY — RESPONSIVE DESKTOP + ANDROID INSTALLABLE WEB APP

UPLOAD TO GITHUB PAGES
1. Extract this ZIP.
2. Replace/add all files and folders in the root of your GitHub repository (keep Code.gs for Apps Script only; do not serve it as the website backend).
3. Commit changes. GitHub Pages must be enabled from main / (root).
4. Keep index.html, code.js, manifest.webmanifest, sw.js and icons/ together in the repository root.

GOOGLE APPS SCRIPT
- Code.gs is the backend source. Install it in the Apps Script project bound to the target Google Sheet, save, then deploy a new Web App version.
- Keep the Web App URL configured in the portal Settings. The PWA install does not change Google Sheets permissions or backend requirements.

INSTALL ON ANDROID (NO PLAY STORE REQUIRED)
1. Open https://emmchakartwork-admin.github.io/staffdaily/ in Google Chrome on Android.
2. Wait for the page to finish loading.
3. Tap Chrome menu (three dots) > Install app (or Add to Home screen) > Install.
4. StaffDaily will appear as an app icon and open in a standalone window.

GOOGLE PLAY STORE
This ZIP creates an installable Progressive Web App (PWA), not an APK/AAB and does not automatically publish to Google Play. Play Store distribution requires packaging the PWA as an Android Trusted Web Activity (TWA), generating a signed Android App Bundle, setting up Digital Asset Links, and completing Play Console developer registration and review.

SECURITY / DATA
- The website is public on GitHub Pages. Do not put passwords, secrets or private API keys in frontend files.
- Attendance data remains in Google Sheets via Apps Script. Offline caching is limited to the static website shell; it does not cache or queue attendance writes.
- Test staff, attendance save and monthly reports after deployment. Back up the spreadsheet before testing.
