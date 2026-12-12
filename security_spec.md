# Security Specification — SevaDispatch

## 1. Data Invariants
1. A `UserProfile` at `/users/{userId}` can only be created by the authenticated user (`uid == userId`) with `role == 'customer'`. Self-escalation to `'worker'` or `'admin'` is forbidden.
2. Only verified Admins (`isAdmin()`) can create, update, or delete `/admins/{userId}` and `/workers/{workerId}`.
3. A `CustomerRegistration` at `/customers/{customerId}` must have `createdByUid == request.auth.uid`, initial `status == 'registered'`, and server-verified `createdAt == request.time`. Only the owner or an Admin can read it (PII protection for `phone` and `address`).
4. A `WorkOrder` at `/work_orders/{orderId}` can only be created by an Admin and must reference an existing `/customers/{customerId}` document via `exists(...)`.
5. Assigned Workers can only update `status` (`in_progress` or `completed`), `workerVoiceNote`, and `updatedAt` on their own assigned `WorkOrder` while `status != 'completed'`. Once `status == 'completed'`, non-admin updates are blocked (terminal state locking).
6. A `VoiceTranscript` at `/voice_logs/{logId}` is strictly scoped to `ownerUid == request.auth.uid` or Admin.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read on `/customers`**: `{ auth: null }` -> `get('/customers/c1')` -> DENIED.
2. **Self-assign Admin role on `/users/{uid}`**: `{ role: 'admin', uid: 'u1', ... }` -> DENIED.
3. **Update role field by non-admin on `/users/{uid}`**: `update({ role: 'worker' })` -> DENIED.
4. **Spoofed `createdByUid` on `/customers`**: `{ createdByUid: 'victim_uid', ... }` -> DENIED.
5. **Unverified email trying to write `/customers`**: `{ email_verified: false }` -> DENIED.
6. **Cross-user PII read on `/customers`**: User B reading User A's customer doc -> DENIED.
7. **Shadow field injection on `/customers` create**: `{ ..., isApproved: true }` -> DENIED (`hasOnly` check).
8. **Fake client timestamp on `/customers` create**: `{ createdAt: '2020-01-01T00:00:00Z' }` -> DENIED (`request.time`).
9. **Oversized ID poisoning on `/customers/{id}`**: `id = 'a'.repeat(200)` -> DENIED (`isValidId`).
10. **Non-admin creating `/work_orders`**: Regular user attempting `create('/work_orders/wo1')` -> DENIED.
11. **Worker modifying `customerPhone` or `priority` on `/work_orders`**: `update({ priority: 'urgent', workerVoiceNote: 'hi' })` -> DENIED (`affectedKeys().hasOnly(...)`).
12. **Worker modifying already completed `/work_orders`**: `existing.status == 'completed'`, worker attempts `update({ status: 'in_progress' })` -> DENIED (Terminal State Lock).
