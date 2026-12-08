# Chittabilas Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Master Gate**: Every subcollection under `/shops/{shopId}` requires the caller to be authenticated (`request.auth != null`), have a verified email (`request.auth.token.email_verified == true`), and be either the bootstrapped owner (`chittabilash@gmail.com`) or a registered member in `/shops/{shopId}/members/{request.auth.uid}`.
2. **Path Variable Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) validates `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) on `{shopId}` and child document IDs.
3. **Validation Blueprints**: Every `create` and `update` enforces strict `hasAll` / `hasOnly`, exact field types, positive/bounded numeric ranges, string `.size()` limits, and `shopId` equality.
4. **Immutable Fields**: `createdAt`, `shopId`, and original `ownerUid` / `createdBy` cannot be altered on update.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on `create`, and `updatedAt` must equal `request.time` on `update`.
6. **PII Isolation**: Customer phone numbers (`customerPhone` in `sales` and `dues`) and member emails are strictly readable only by verified shop members, never via blanket `isSignedIn()` rules.
7. **Admin Isolation**: Only shop owners/admins (`isAdmin(shopId)`) can create, update, or delete `staffUsers` or `approvedEmails`.

## 2. The "Dirty Dozen" Payloads
1. Unauthenticated read of `/shops/chittabilas_main/products` -> `PERMISSION_DENIED`
2. Authenticated user with `email_verified: false` reading `/shops/chittabilas_main/dues` -> `PERMISSION_DENIED`
3. Authenticated non-member user reading customer phone PII in `/shops/chittabilas_main/dues` -> `PERMISSION_DENIED`
4. Shadow field injection (`{ ..., isAdmin: true }`) on product create -> `PERMISSION_DENIED`
5. ID poisoning (`productId` > 128 chars or containing invalid symbols) -> `PERMISSION_DENIED`
6. Negative stock or negative buyingPrice in product payload -> `PERMISSION_DENIED`
7. Client-forged past `createdAt` timestamp on sale creation -> `PERMISSION_DENIED`
8. Non-admin member attempting to create a `staffUsers` document -> `PERMISSION_DENIED`
9. Updating immutable `createdAt` or `shopId` on existing product -> `PERMISSION_DENIED`
10. Blanket list query on `approvedEmails` for another user's email -> `PERMISSION_DENIED`
11. Oversized string (> 160 chars) in `productName` -> `PERMISSION_DENIED`
12. Creating a member document for a different UID (`memberId != request.auth.uid`) -> `PERMISSION_DENIED`
