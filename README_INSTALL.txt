EMMCHAK STAFFDAILY — GITHUB PAGES + GOOGLE SHEETS (UPDATED)

FILES
- index.html : GitHub Pages dashboard and aligned print report
- code.js    : browser logic, report generation and verified Sheets sync
- Code.gs    : Apps Script backend; install this in Apps Script, not GitHub Pages

A. UPDATE GITHUB PAGES
1. Extract this ZIP.
2. In https://github.com/emmchakartwork-admin/staffdaily replace index.html and code.js.
3. Commit the changes to main. Keep both files in the repository root.
4. GitHub Pages should already be enabled at Settings > Pages > main > /(root).

B. UPDATE GOOGLE APPS SCRIPT (REQUIRED FOR SHEETS SAVING)
1. Open the Google Sheet intended for StaffDaily data.
2. Choose Extensions > Apps Script.
3. Replace the entire Code.gs content with this ZIP's Code.gs.
4. Save.
5. In the Apps Script function selector choose setupSpreadsheet and click Run.
6. Approve the requested Google Sheets permissions. This creates the required tabs and stores the spreadsheet ID.
7. Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy.
8. Copy the Web App URL ending in /exec. Deployment must execute as you. Set access to the intended staff access level; anyone-with-link access exposes attendance data to people with the link, so use only if approved by your organization.

C. CONNECT THE WEBSITE
1. Open https://emmchakartwork-admin.github.io/staffdaily/.
2. Open Settings & Google Sheets Sync.
3. Paste the latest Web App URL ending in /exec and click Save URL & connect.
4. Wait for the badge to say Connected.
5. Save one test attendance entry. Settings should then show "Saved to Google Sheets" with counts for staff, attendance, notes and tasks.

GOOGLE SHEETS TABS
- Staff: employee ID, name, department, active flag.
- Attendance: one row per employee per date, with status, remark, entered-by, approval and update time.
- PharmaQuotes: quote/date/author data.
- DailyNotes: daily notes.
- WorkTasks: task details and status.
The monthly and daily reports are generated from the Attendance tab; the report itself is not a separate saved tab. Use the Attendance rows as the source data for monthly reports.

REPORT PRINTING
- Monthly report headers use day numbers only (01 to 28/29/30/31).
- All calendar days for the selected month are included.
- Print layout uses A4 landscape with aligned staff, department, date, totals and remarks columns.
- In the print dialog choose Landscape. If the browser offers scale, choose Fit to page.

IMPORTANT DATA SAFETY
- Before testing, make a copy of the Google Sheet as a backup.
- This portal sync currently writes the current browser workspace as a complete snapshot across the tabs. Connect and load the spreadsheet before editing. Do not let multiple staff edit simultaneously until a merge-based multi-user save is implemented.
- If the website says "Save not verified", check that setupSpreadsheet() was run and that a NEW Apps Script deployment version was deployed. Re-paste the newest /exec URL if the deployment URL changed.
