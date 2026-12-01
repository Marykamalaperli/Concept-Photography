# Administrator and employee accounts

## Prepare a fresh workspace

The persistent application starts with empty business tables. Run the local provisioning command from the reviewed checkout when `DATABASE_PATH` points to the approved workspace data file. For a fresh installation this creates **Concept Photography**, `conceptphotography07@gmail.com`, with the **Super Administrator** role. Run the command directly in the authorized server terminal. Enter a unique temporary password twice at the hidden prompts.

```powershell
npm.cmd run create-local-admin
```

The command preserves an existing administrator account and password when repeated. A legacy import can include an existing, unenrolled primary administrator. Use `npm.cmd run create-local-admin -- --enroll-existing EMAIL` with that account's existing email to enroll it once. Existing enrolled accounts keep their credentials during upgrades.

## Complete the first sign-in

1. Enter the authorized company email and temporary password on the workspace sign-in page.
2. Provide the current temporary password and a new password twice. Each field has a visibility button. Saving replaces the temporary password and revokes sessions using it.
3. Confirm the administrator name and login email, company name and India Standard Time. Review the work and attendance disclosure. Add a profile photo or adjust appearance if desired.
4. Continue to the dashboard. The optional office setup checklist covers office pins, GPS and working hours, holidays, employees, initial assignments, notifications and backups. It stays available in Settings after the dashboard reminder is dismissed.

Use **My profile → Change password** or **Settings → Administrator security** for a later change. Use **Edit administrator profile** and verify your current password to update the login email. On an email change, sign in again using the new address. The workspace uses Asia/Kolkata for scheduling, attendance, reporting and payroll dates.

## Add an employee and share the sign-in details

1. Open **Employees → Add employee**. Enter the name and login email. **Employee** is the default access role.
2. Enter a password or choose **Generate password**. The application creates a strong temporary password on the device. Use the eye button to check it. Keep **Require a password change at first sign-in** selected for ordinary invitations.
3. Use **Personal details** and **Employment** to include additional information, or fill these in later. The workspace generates an employee ID when the field is blank. Custom IDs are unique and use letters, numbers, hyphens and underscores. The existing `CP-00000` series is reserved for records carried forward from a prior installation.
4. Choose **Create employee account**. The one-time handover panel lets you copy the login email, employee ID, temporary password and workspace URL. Share them directly and privately with the employee, then close the panel. If you need another copy after closure, reset the password.
5. The employee replaces the temporary password, confirms their profile and reads the work-session location disclosure. The optional setup guide then covers attendance, assigned work, permissions and phone installation.

The application stores scrypt password hashes. Existing passwords cannot be retrieved. Temporary credentials exist in the open form or handover panel and are sent only as needed to the HTTPS workspace. The handover panel clears the password on closure.

## Manage an employee

Use the directory filters to find an employee and open their profile. **Edit employee** covers contact information, designation, department, work location, employment, supervisor, login email and access role. Use the corresponding links for attendance, schedules, payslips, client and project scope, confidential Employee Insights and audit activity.

Website account access and employment status are distinct controls. Use **Account actions** for these changes.

| Action | Effect |
| --- | --- |
| Reset password | Replace the password, end all signed-in sessions, revoke private calendar and push registrations, and require a new password next time. |
| Revoke active sessions | Require sign-in again with the current password. |
| Suspend or deactivate | Block sign-in, revoke sessions and integrations, and close any open attendance or task timers. |
| Archive | Retain the employee's assignments, attendance, payslips and financial history with sign-in disabled. |
| Restore | Put the archived profile back in service with access disabled. Activate separately when appropriate. |
| Activate | Re-enable sign-in for a profile with a credential. |

Designation describes the person's job. Access role controls the permissions assigned via **Employees → Role permissions**. Use the existing client and project scope controls to apply delegated capabilities to specific records. Updating an employee's access role or login email revokes their current sessions. Account changes appear in Audit history without password values. The workspace's sole primary administrator is protected at both the application and database layers.

## Recover the primary administrator

Use an authorized Windows account with access to the intended database and backup directory. Confirm the configured file and take a backup if the database is accessible. Run the recovery command with the current administrator email, including any approved address change. The command prompts for a new temporary password in the local terminal.

```powershell
npm.cmd run create-local-admin -- --recover conceptphotography07@gmail.com --confirm
```

Recovery preserves business records and replaces the password hash, invalidates active sessions, calendar links and mobile registrations, and records the local recovery in the account audit. The administrator must change the temporary password at their next sign-in.

[Exact Windows commands](WINDOWS_ACCOUNT_ROLLOUT.md) · [Operations and recovery](OPERATIONS.md)
