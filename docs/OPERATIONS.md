# Office workspace operations

## Architecture and security

The Node.js server serves the branded frontend, CSS, local fonts and authorized API. SQLite keeps business records, timestamps, session hashes, and reminder delivery state on the office machine. The browser signs in on the same origin using an HttpOnly, SameSite session cookie. HTTPS additionally enforces the Secure cookie flag. Sessions expire after 12 hours. Failed login attempts are rate limited in SQLite. Changing an employee’s password or deactivating an account revokes its sessions. Private calendar tokens are stored as hashes. The admin can review recent account access events in Employees.

The API enforces employee ownership, admin authorization, JSON validation and same-origin mutation checks. An inactive user’s history remains attached to the original account. Browser GPS requires permission and a recent, accurate reading. Browser coordinates can be manipulated. Offline mode shows a generic reconnect screen and keeps private records out of the service worker cache. GPS observations are sent only when valid and online.

## Administrator workflow

1. Open **Employees** to enroll staff, reset passwords, change account access or review access history.
2. Use **Business settings** for office pins, work hours, GPS, leave, deadlines, task evidence, and retention. The default requirement is 480 minutes. Work policy versions apply by effective date.
3. Book shoots from **Shoot calendar**. Enter coordinates or an optional Google Maps link and add extra stops as needed. Review lead and crew conflicts. Mark the shoot complete to schedule editing and a delivery deadline.
4. Use **Attendance** to review a location gap or process a time adjustment. An interrupted location check creates a review record. It leaves the shift open and does not deduct automatically from pay. Account deactivation is shown as a separate administrative closure.
5. Use **Finances** for payment due dates, overdue balances and CSV export. Monthly cash reports use the payment or expense date. Shoot balances use the shoot date and all payments attached to that shoot.
6. Use **Approvals** for work and HR requests. Publish payroll records, company holidays and announcements through their respective sections.

## Employee workflow

Sign in with your assigned account. Under **My profile**, maintain a private notepad or change your password. The notepad is available only to its owner through the application. An operator with direct access to SQLite or backups can read the stored data.

Select the office or an assigned shoot and check in with GPS. A verified departure beyond the geofence automatically closes the working interval. Returning to the same eligible pin resumes attendance unless you cancelled automatic return. Keep the page available to the browser. A locked phone or suspended tab can pause GPS. After the grace period, the workspace flags location as unverified and stores the interruption for review. It requests a fresh GPS reading as soon as feasible. Use **Notifications → Test GPS** for a device check or **Request a time change** to submit a correction.

Use **My Schedule → Connect calendar** to create a private calendar URL. Calendar clients need network access to the office URL and control their own refresh interval. Keep the subscription link private. Revoke or replace it if it was shared unintentionally.

Work reminders appear in the workspace independently of Web Push. If your admin enabled optional Web Push, register each compatible browser or installed app under **Notifications**. A test reminder checks whether the browser provider accepted the message. Delivery on a locked or offline phone depends on browser and device settings.

## Backup and recovery

From the checkout, run:

```powershell
.\scripts\backup.ps1
node .\scripts\database-backup.js verify D:\ConceptBackups\YOUR-SNAPSHOT.sqlite
.\scripts\restore.ps1 -Backup D:\ConceptBackups\YOUR-SNAPSHOT.sqlite -NewDatabase C:\ConceptPrivate\verified-recovery.sqlite
```

The online backup uses SQLite’s snapshot API. Backup rotation only applies to workspace snapshot filenames in the configured directory. Restoration always writes a new file. For production recovery, stop the workspace, retain the current database, and select the verified recovery file using `DATABASE_PATH`. Restart and run the health check and a sign-in test. For a code rollback after a schema migration, restore both the previous commit and its corresponding verified snapshot. Store at least one protected backup separately from the data drive.

Record the reviewed commit and the database and attachment locations for each verified backup. Test `npm run migration:rehearse` against the pinned candidate, then rehearse the separate Windows backup and restore commands on the office machine using synthetic records. [Office acceptance](PRODUCTION_ACCEPTANCE.md)

## Troubleshooting

- **Cannot sign in after migration**. Verify the configured database and re-enroll the administrator under the same email. Employee password resets are available in Employees.
- **GPS unavailable on a phone**. Check the HTTPS certificate, location permission, and browser status. Compare the coordinates using Device checks.
- **Health check fails**. Use the local URL first. Check the server output, `data/logs`, or Task Scheduler history, `.env`, and the database directory permissions. Then test the proxy’s HTTPS address.
- **Controlled shutdown**. For a foreground server, use Ctrl+C and check for the shutdown confirmation in the console. With a managed service on Linux, send SIGTERM and wait for the same confirmation. The server finishes accepted requests and running maintenance before closing SQLite. Check the Windows Task Scheduler stop and restart behavior during office acceptance.
- **Calendar events lag**. Check that the calendar device can reach the office hostname and that its subscription is active. Calendar providers refresh on their own schedules.
- **Backups are missing**. Check the Windows backup task’s result, writable destination and free storage. Run a manual backup and verify the result before retrying the task.

## Daily plans, attendance and worksheets

- Employees prepare the next working day in **Daily plans** and submit it by the configured local deadline, 6:00 PM IST by default, or before explicitly ending the shift. Holidays, the weekly day off, and approved full-day leave determine the next working day. An administrator approves the plan before it creates tasks. Use a revision before work starts and individual change requests afterwards.
- Company location accepts the primary office and up to nine additional pins. Business settings define the office and shoot radii, maximum GPS accuracy, and two to four consistent observations for automatic departure and return. Keep the browser open for reliable tracking.
- The time clock supports timed lunch, personal breaks and assigned shoot travel. End shift can close attendance when GPS is unavailable. The recorded departure and any gaps, missing plan or hours shortfall go to the administrator in Approvals. Checkout and travel can also be used between locations. Employees should choose End shift when finishing the working day.
- Worksheets use Asia/Kolkata dates. Daily totals apply the break and travel rules effective on each date and account for overlapping intervals once. Weekly reports run Monday–Sunday. CSV opens in Excel, and the print view supports PDF. The shift review retains the policy date and totals recorded when the shift ended.
- Employee responses and worksheets return a location-recorded indicator for each clock event. The employee’s assigned site pin, verification times and recorded hours remain available for geofence tracking and attendance review. The administrator’s Attendance page can display the precise recorded fix until the configured retention policy clears it.

## Projects, evidence and revenue

- Create a client and project before booking a shoot. Upload a private file, then attach it as a project resource to share with assigned crew and editors. Authorized delegates can manage only the records granted to them. The **View project reports** permission grants financial reporting for those specific projects.
- Set the Data Storage Manager under **Footage storage**. Select Sai's existing employee account when available. Each completed shoot creates one verification. The assigned employee confirms transfer and storage, supplies drive and backup references and submits a PNG or JPEG screenshot. An administrator or authorized delegate reviews it. Use **Queue historical shoots** to select earlier completed bookings.
- A completed shoot can have amount-based or percentage-based revenue allocations for its crew and editors. Percentages round down to whole paise. Clear allocations before changing the shoot value. Contribution reports use the completion date and closed shoot or editing sessions, and leave receipt and payroll totals separate.
- Finance reports support monthly, yearly and all-time views, receipt and expense categories, client and project breakdowns, CSV and print/PDF. Cash profit always equals received payments minus expenses recorded in the report period.

## Private attachments and recovery

- The default file directory is beside the SQLite database, using the database filename followed by `.files`. To use a separate private drive, set `FILE_STORAGE_DIRECTORY` to a directory dedicated to this workspace and restrict its operating-system permissions to the service and backup accounts.
- Uploads accept PNG, JPEG and PDF, with a 10 MB limit for work files and a 3 MB limit for profile photos. Downloads require a signed-in account with access to the record. Evidence and shared resources stay attached until the corresponding workflow permits unlinking.
- Removing an attachment immediately revokes download access. Its disk copy expires under **Business settings**, with `FILE_RETENTION_DAYS` as the server default. The same screen controls backup retention and optional removal of precise historical GPS fixes and detailed business audit metadata. Operational rows, clock times, site labels and audit event summaries continue to support reporting.
- Each backup contains a verified SQLite snapshot and, if attachments exist, an adjacent directory named by appending `.files` to the snapshot filename. Keep the pair together. Backup and restore verify attachment sizes and SHA-256 checksums.
- Run `node scripts/database-backup.js verify <backup.sqlite>` against the pair. Restore to a new SQLite file using the existing restore script. Its attachments restore into the new file’s adjacent `.files` directory. Point `DATABASE_PATH` and any custom `FILE_STORAGE_DIRECTORY` at the restored pair after verification.

## Delegated administration and offline work

Open **Employees → Role permissions** to select capabilities, **Access role** to assign the role and **Client and project access** on the employee row to grant the relevant records. Delegates use **Client and project desk** and **Review queue**. Each API request checks current permissions and scope. The general audit, payroll, company finance and account controls remain administrator access.

The workspace can store encrypted employee note edits, work logs, attendance or leave requests, daily plan drafts and private task progress or completion drafts while the authenticated tab is open. Reconnect under the same account to sync. A stale change appears under **Saved updates**, where that account can recover the text before deciding how to apply it. Final approval, uploads and GPS checks require a connection. Offline sign-out immediately clears the local workspace view and revokes the previous server session once the device reconnects.

If the connection drops while an employee uses End shift, the browser pauses GPS monitoring and encrypts the departure for the office server. Once the workspace says the report was saved on the device, the report can survive a reload and will be sent after the same employee reconnects or signs in again. If browser storage is unavailable, the message asks the employee to keep the tab open. The server records a GPS-unverified departure requiring review. If the shift has already changed, it preserves the existing record and alerts the administrator. Review the attendance and business audit before applying a time correction. Pending encrypted departures remain tied to the office database and may require manual correction after restoring a snapshot taken before the encryption keys were created.

The worksheet’s work performance panel shows facts from the selected employee and date period. A missing check-in is shown separately from approved unpaid leave. Task comparisons skip periods with confirmed leave, official travel, GPS verification gaps or task approvals and schedule changes.


## Flexible work and receipt growth

When assigning a non-shoot task, choose **Assign without a scheduled start** to place it on the employee’s board without a calendar date. It does not trigger time-based reminders. The **Next available task** panel prioritizes assigned work that is ready. A later approved reschedule gives the task a start time and retains previously recorded work.

The **Receipt growth** panel compares recorded cash receipts with the prior month or the prior year. When the selected period is incomplete, the comparison uses the same elapsed date in the prior period. A percentage appears when the prior period has recorded receipts.

## Optional mobile work updates

Enable mobile alerts on a supported device to receive 30-minute scheduled-start reminders. Turn on work updates separately on that same device for actionable task, approval, lunch, footage and shift alerts. The studio still receives its in-app notices when Web Push is disabled. Web Push uses the device browser’s delivery service and needs an internet connection. Project names, client details and employee notes stay in the signed-in workspace for work-update alerts.

## Confidential employee insights

Open **Employee Insights** to load an employee’s daily, weekly or monthly worksheet. Use the Employee directory to open a specific person. The live report recalculates historical days from dated work policies and approved records. Task comparisons use eligible work. Leave, authorized travel and GPS interruptions provide context outside those comparisons.

The office server checks for due reports every minute. Its default time is 00:15 IST on the configured weekly day off. Change the time from **Weekly reports**. The first report covers seven calendar dates and later reports begin after the previous close. A policy change to the weekly day off can shorten or extend one interval. Monthly totals close at the same configured time on the first of the next month. Snapshots reflect records available when they were prepared and use the reporting cutoff for timed intervals. Use the live worksheet for later corrections. The scheduler resumes from its saved cursor after a restart, processing one reporting date per background cycle when catching up.

Choose **Entire workforce** for the weekly overview or select one employee for the detailed report. **Print weekly report** produces the A4 print view, which the browser can save as PDF. **Export weekly CSV** downloads the selected scope. Record confidential observations, evaluations and follow-up from **Confidential notes**. For ordinary report commentary use **Add remark** on a worksheet. Use the separately labelled employee-visible feedback field to send a message from shift review.

[Office acceptance](PRODUCTION_ACCEPTANCE.md)


## Account operations

Provision the first authorized administrator locally and use Settings to manage the company profile. Keep employee invitations inside the administrator workspace. Save the initial credentials privately during handover and replace them at first sign-in. Resetting or disabling access revokes sessions and integrations. Archiving preserves records. Local administrator recovery requires the existing account email and an explicit confirmation argument. [Account management](ACCOUNT_MANAGEMENT.md)

Schema 29 creates a verified SQLite snapshot before upgrades. Use the standard full backup for attachments and normal recovery. `npm.cmd run inspect:data` is read-only and reports the installation origin and selected table counts. Confirm the origin of any suspected rehearsal data before requesting cleanup. [Windows data inspection and cleanup](WINDOWS_ACCOUNT_ROLLOUT.md#review-suspected-rehearsal-data)
