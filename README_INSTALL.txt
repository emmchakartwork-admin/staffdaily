STAFFDAILY — EMPTY STAFF / GOOGLE SHEETS FIX

This package preserves the monthly print alignment updates and fixes the empty staff roster issue.

1) GitHub Pages
- Replace index.html and code.js in the root of:
  https://github.com/emmchakartwork-admin/staffdaily
- Commit the changes.

2) Google Apps Script
- Open the SAME Google Sheet used by StaffDaily.
- Extensions > Apps Script.
- Replace Code.gs with this package's Code.gs.
- Save.
- Run setupSpreadsheet() once and approve access.
- Deploy > Manage deployments > Edit > New version > Deploy.
- Copy the Web App URL ending /exec.

3) Reconnect the website
- Open https://emmchakartwork-admin.github.io/staffdaily/
- Open Settings & Google Sheets Sync.
- Paste the newly deployed /exec URL and click Save URL & connect.
- Check that status says Connected.

FIX DETAILS
- If the Staff tab has headers but no employee rows, setupSpreadsheet() now adds the six original staff.
- The browser no longer replaces its existing roster with an empty staff array from the backend.
- Existing Staff rows are not overwritten by setupSpreadsheet().
- Keep a backup of the spreadsheet before testing. The app's saveWorkspace function replaces the contents of its managed tabs with the submitted workspace snapshot. Avoid simultaneous edits.

If the page still says Not connected, the Apps Script URL has not been saved in that browser's local storage or the URL/deployment permissions are incorrect.
