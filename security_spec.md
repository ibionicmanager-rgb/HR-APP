# Security Specification — IBI HR

## Data Invariants
1. All Firestore writes require `request.auth != null && request.auth.token.email_verified == true`.
2. Only bootstrapped admin (`ibionic.manager@gmail.com`, verified) or active members in `/members/{email}` with `role == 'Admin'` have Admin privileges.
3. Unlisted Gmail accounts cannot read or write any HR collection (including employee PII, salaries, attendance, expenses, or leaves).
4. Staff role users can only `list`/`get` their own attendance, leaves, and payroll records (`resource.data.employeeEmail == request.auth.token.email.lower()`).
5. Manager role users can manage attendance, leaves, expenses, and candidates, and read employees/holidays/settings, but cannot delete employees or modify `members`, `roleConfigs`, or `settings/company`.
6. Every string field is strictly bounded with `.size() <= MAX`. Every document ID matches `^[a-zA-Z0-9_\-]+$` (except `/members/{email}` which validates a lowercase email format).
7. Every create/update enforces strict key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update) and server timestamps (`request.time`) on `createdAt`/`updatedAt`.
8. Terminal state locking: once a `LeaveRequest` is `Approved` or `Rejected`, non-Admin users cannot alter its status.

## Dirty Dozen Adversarial Payloads
1. Unverified email claiming `ibionic.manager@gmail.com` tries to read `/employees`.
2. Random signed-in Gmail user not in `/members` tries to list `/employees`.
3. Shadow field injection: Admin creates `/employees/e1` with extra `isSuperUser: true`.
4. ID poisoning: Attacker writes `/attendance/<1500-char-id>`.
5. Self-privilege escalation: Staff updates `/members/{ownEmail}` to set `role: "Admin"`.
6. Client timestamp spoofing: Manager creates `/leaves/l1` with fake `createdAt: "2020-01-01"`.
7. Cross-employee PII read: Staff queries `/payrollRecords` without filtering to own `employeeEmail`.
8. Value poisoning: Manager updates `/expenses/x1` setting `amount: "not-a-number"`.
9. Negative/huge salary injection: Employee created with `salary: -50000`.
10. Status shortcutting: Staff approves their own `LeaveRequest` (`status: "Approved"`).
11. Unbounded array poisoning: Writing `allowedTabs` with 50 items to `/roleConfigs/custom`.
12. Deleting locked employee record as a Manager.
