# GROUPWARE Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: User email addresses exist exclusively under `/users/{userId}` and are readable only by the owning user or verified global admin (`ebatesemawr@gmail.com`). Workspace member docs (`/workspaces/{workspaceId}/members/{memberId}`) never contain emails or phone numbers.
2. **Master Gate Membership**: Every read and write on subcollections (`elements`, `proposals`, `votes`, `auditLogs`, `notifications`) verifies active membership under `/workspaces/{workspaceId}/members/{request.auth.uid}` or workspace ownership (`instructorId == request.auth.uid`).
3. **Propose-Approve-Commit Integrity**: Project elements cannot be unilaterally deleted or overwritten by non-members. Proposals start in `status: 'pending'` with `approvalCount == 0` and `rejectionCount == 0`. Terminal statuses (`committed`, `rejected`) are permanently locked against non-admin updates.
4. **One Vote Per Member**: Votes are keyed strictly by `voterUid`, matching `request.auth.uid`, and are immutable after creation (no vote flip/delete).
5. **Append-Only Audit Trail**: `auditLogs` cannot be modified or deleted by any client (including workspace instructors). Every log entry enforces 64-character lowercase hex SHA-256 `prevHash` and `digest`.
6. **Privilege Escalation Prevention**: Users can only register with `globalRole: 'student'`. Rubric weights (`maxMarks`, `weightProposals`, `weightCommits`, `weightReviews`, `weightConsistency`, `equityCurve`, `quorumMode`) can only be modified by the workspace's `instructorId` or verified admin.
7. **Temporal Integrity & Path Hardening**: Every ID matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars). Timestamps (`createdAt`, `updatedAt`) strictly match `request.time`.

## 2. Dirty Dozen Adversarial Payloads
1. **Role Self-Escalation**: Creating `/users/u1` with `globalRole: "instructor"`. Expected: `PERMISSION_DENIED`.
2. **Shadow Field Injection**: Updating `/users/u1` with `{ displayName: "Bob", isAdmin: true }`. Expected: `PERMISSION_DENIED`.
3. **PII Cross-Read**: User `u2` executing `get /users/u1`. Expected: `PERMISSION_DENIED`.
4. **Email Spoof Attack**: Unverified token (`email_verified: false`) claiming admin email `ebatesemawr@gmail.com`. Expected: `PERMISSION_DENIED`.
5. **Path ID Poisoning**: Creating `/workspaces/<1500 char junk>` or `/workspaces/bad$id`. Expected: `PERMISSION_DENIED`.
6. **Fake Proposer Spoofing**: User `u2` creating a proposal with `proposerId: "u1"`. Expected: `PERMISSION_DENIED`.
7. **Pre-Approved Proposal Shortcut**: Creating a proposal with `status: "committed"` or `approvalCount: 3`. Expected: `PERMISSION_DENIED`.
8. **Double Voting / Impersonation**: User `u2` writing `/proposals/p1/votes/u1`. Expected: `PERMISSION_DENIED`.
9. **Vote Tampering**: Updating or deleting an existing vote document. Expected: `PERMISSION_DENIED`.
10. **Terminal State Re-opening**: Updating a `committed` proposal back to `pending`. Expected: `PERMISSION_DENIED`.
11. **Audit Log Forgery/Deletion**: Updating or deleting `/auditLogs/log1`, or writing an invalid non-hex digest. Expected: `PERMISSION_DENIED`.
12. **Student Rubric Tampering**: A non-instructor workspace member updating `maxMarks` or `weightProposals` on `/workspaces/ws1`. Expected: `PERMISSION_DENIED`.
