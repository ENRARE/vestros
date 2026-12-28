# Vestros Circles Phase 2B.2 Invitations Design

## Scope

Add exact-wallet, offchain Circle invitations and proposed-member coordination to the shared Bun/SQLite backend. Existing wallet authentication, bearer sessions, Circle draft ownership, and GrantHub compatibility remain in place. No contract, USDC, deployment, indexing, or notification changes are included.

## Invitation token handling

Each creator invitation generates 32 cryptographically random bytes encoded as a URL-safe token. The raw token is returned once to the creator for link construction and is never stored, logged, included in audit notes, or returned by list/preview APIs. SQLite stores only a SHA-256 token hash with a unique constraint. Preview requires the raw token and returns minimum public draft terms. Acceptance and decline require both the raw token and a valid V2 bearer session.

Tokens are bound to one invitation, one intended lowercase wallet address, one draft version, and one expiration. Repeated acceptance is idempotent for the same wallet and version; a token cannot be used by another wallet. Revoked or expired invitations cannot transition.

## Authorization model

- Draft owner is derived from the authenticated bearer session.
- Only the owner can create, list, revoke, remove, or change proposed roles for invitations on their draft.
- Preview is token-authorized and exposes no private member list.
- Accept/decline derives the actor from the bearer session and requires exact equality with `invitee_address`.
- The creator cannot accept an invite for another wallet, even if they know the token.
- Proposed roles are offchain intentions and never change policy contract signer permissions.

## Agreement versioning

Every invitation stores `draft_version`, a canonical JSON snapshot of material terms, and its SHA-256 hash. Material fields include contribution amount, frequency, member limit, members, signers, threshold, settlement mode, deadlines, and start date. When a draft update changes the material hash, all accepted invitations for that draft move to `review_required`; pending invitations update to the new version only through explicit owner action/API behavior. A participant must accept the current invitation version again. Historical snapshots remain immutable for auditability.

## State transitions

`pending -> accepted | declined | expired | revoked`

`accepted -> review_required` only when the creator changes material terms.

`review_required -> accepted` only after the intended wallet accepts the current token/version.

Terminal `declined`, `expired`, and `revoked` records cannot be accepted. Acceptance and capacity checks occur inside one SQLite transaction. Accepted/review-required rows count toward capacity to prevent overbooking; duplicate invitees are prevented by a draft/address unique index.

## API surface

- `POST /api/circles/drafts/:draftId/invitations` — owner-only create, idempotency-key aware.
- `GET /api/circles/drafts/:draftId/invitations` — owner-only management list.
- `GET /api/circles/invitations/:token/preview` — unauthenticated minimum preview.
- `POST /api/circles/invitations/:token/accept` — authenticated exact-wallet acceptance.
- `POST /api/circles/invitations/:token/decline` — authenticated exact-wallet decline.
- `POST /api/circles/invitations/:id/revoke` — owner-only revoke.
- `DELETE /api/circles/invitations/:id` — owner-only remove proposed member before activation.
- `PATCH /api/circles/invitations/:id/role` — owner-only proposed-role update.
- `GET /api/circles/drafts/:draftId/members` — owner-only proposed-member workspace.

All mutation failures are structured JSON. No endpoint presents an invitation acceptance as onchain membership or signer authorization.

## Security controls

Secure randomness, hashed secrets, expiration, revocation, exact-wallet binding, rate limits, owner predicates, audit records, transaction boundaries, unique constraints, material snapshots, and server-side financial fail-closed policy. Tokens are not placed in analytics or logs. Frontend preview pages must use `Referrer-Policy: no-referrer` where deployed.

## Acceptance criteria

A creator can invite four distinct wallets to a five-member draft. Each intended wallet can authenticate independently, see the same proposed terms, and accept or decline once. Wrong-wallet, replayed, expired, revoked, stale-version, capacity, and unauthorized-role operations fail safely. Existing Vesting, GrantHub, and wallet authentication remain functional.
