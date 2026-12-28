# Vestros Circles Phase 2B.1 Backend Design

## Intent

Add secure, persistent Circle draft coordination to the existing Vestros Bun/SQLite backend without creating a second authentication or database system. Phase 2B.1 supports offchain drafts only; it does not create invitations, index blockchain events, send notifications, or move USDC.

## Existing architecture assessment

- `server/index.ts` is the single Bun HTTP entry point and dispatches additive route handlers.
- `server/db.ts` owns one WAL-mode SQLite database and additive schema versions through v6.
- `server/auth.ts` already implements nonce issuance, viem signature verification, bearer sessions, and session lookup.
- `server/rate-limit.ts` provides in-process request limits suitable for the current single-process deployment.
- `auditLog()` and `notify()` are shared database helpers.
- GrantHub frontend code currently uses `/api` and local storage bearer tokens. Vite proxies `/api` in development, but a static host may return SPA HTML for unknown paths.
- Vesting indexing already demonstrates additive checkpoints and verified chain-scoped records.

## Goals

- Generalize authentication challenge construction while preserving existing GrantHub sessions and message compatibility.
- Add versioned Circle draft storage with strict owner authorization.
- Add typed, JSON-only `/api/circles` endpoints for owned drafts.
- Make API configuration explicit on the frontend and reject HTML/fallback responses.
- Enforce `CIRCLES_FINANCIAL_ENABLED=false` server-side for all future Circle financial routes.
- Keep modules reusable by future Vestros products.

## Non-goals and anti-goals

- No invitation tokens, acceptance, member administration, event indexing, notifications, reports, or transaction submission in this milestone.
- No Circle Solidity, ABI, deployment, or financial semantic changes.
- No automatic session invalidation. Existing seven-day bearer sessions remain valid; new challenge context is additive and versioned.
- No frontend assumption that a backend exists merely because a route returns HTTP 200.

## Approach

The approved approach is to extend the existing server. A common auth module will expose a versioned Vestros challenge format for new clients while retaining the existing GrantHub message verifier for legacy sessions/challenges. Circle storage gets its own focused module and migration helpers, but uses the shared `db`, `requireAuth`, rate limits, and audit log.

## Authentication compatibility strategy

New endpoints use `buildVestrosSignMessage()` with domain, chain ID, wallet address, nonce, and expiration. Nonces store a `purpose` and `chain_id`; they are single-use and expire after five minutes. Verification validates the nonce row, exact normalized address, expiration, purpose, chain, and signature before deleting the nonce.

Existing `/api/auth/nonce`, `/api/auth/verify`, and `/api/auth/session` remain available with their existing GrantHub message format. New clients use `/api/auth/challenge` and `/api/auth/verify-v2`. Existing bearer rows remain valid until their normal expiry. Wallet mismatch remains a frontend concern and server authorization always comes from the bearer token.

## Database design

Migration v7 adds:

`circle_drafts`

- `id` UUID primary key
- `owner_address` normalized wallet address
- `name`, `description`, `circle_type`, `visibility`
- `member_limit`, `contribution_amount`, `frequency`, `start_date`
- `contribution_deadline_days`, `payout_deadline_days`
- `settlement_mode`, `threshold`
- `members_json`, `signers_json`
- `status` constrained to `draft` or `pending`
- `version` optimistic idempotency/version counter
- `created_at`, `updated_at`

Indexes cover owner and updated time. Draft records are explicitly offchain and have no vault address, transaction hash, balance, or membership confirmation columns.

## API contract

All responses are JSON with `{ error, code }` for failures. The server sets `Content-Type: application/json` and never treats a client-submitted status as onchain.

- `GET /api/auth/challenge?address=...&chainId=...&purpose=circle`
  - Public, rate limited. Returns `{ version, nonce, expiresAt, domain, chainId, address, message }`.
- `POST /api/auth/verify-v2`
  - Public, rate limited. Accepts `{ nonce, signature, address, chainId, purpose }`; returns `{ token, address, expiresAt }`.
- `GET /api/circles/backend-status`
  - Public JSON health/config response; never claims financial availability.
- `GET /api/circles/drafts`
  - Authenticated owner list.
- `POST /api/circles/drafts`
  - Authenticated create. Optional client `idempotencyKey` is scoped to owner and stored in the draft idempotency table.
- `GET /api/circles/drafts/:id`
  - Authenticated owner-only retrieval.
- `PUT /api/circles/drafts/:id`
  - Authenticated owner-only update with validation and optional `expectedVersion`.
- `DELETE /api/circles/drafts/:id`
  - Authenticated owner-only deletion; writes an audit record.

No endpoint accepts a vault address as proof of deployment or membership.

## Validation and authorization

Server validation mirrors the frozen factory constraints where draft fields correspond to contract inputs: address format and uniqueness, member limit 1–32, signer preset 3 or 5, strict-majority threshold, positive six-decimal USDC amount, and ordered deadlines. Offchain descriptive fields have bounded lengths. Every mutation derives `owner_address` from `requireAuth`, not request JSON.

## Frontend API behavior

Add a Circle API client with configurable `VITE_VESTROS_API_BASE_URL`, defaulting to `/api` only when explicitly allowed by runtime configuration. It requires JSON content type, rejects HTML bodies, returns a typed unavailable-backend error for network failures, and never falls back to local success. Existing GrantHub API behavior is unchanged.

## Threat model

- Stolen or replayed signatures: nonce purpose, chain, expiry, single-use deletion, and exact address binding.
- Bearer theft: HTTPS deployment requirement, expiry, no token echoing in logs, and owner checks on every draft route.
- IDOR: draft queries and mutations include authenticated owner predicates.
- Duplicate writes: owner-scoped idempotency keys and optimistic version checks.
- Malformed financial terms: server validation and string storage for USDC raw values.
- SPA fallback confusion: content-type and JSON-shape checks.
- Financial activation bypass: backend config is independent of Vite and no financial route exists in this milestone.
- SQLite concurrency: WAL mode, transactions, and unique owner/idempotency constraints.

## Testing and acceptance criteria

- Unit tests cover v2 challenge creation, invalid signatures, expiry, replay, purpose/chain mismatch, draft validation, ownership, idempotency, version conflicts, deletion, and disabled financial behavior.
- Migration tests confirm v7 is additive and existing GrantHub rows remain readable.
- Route tests confirm structured JSON errors and no HTML success interpretation.
- Existing server tests, TypeScript, targeted lint, frontend tests, and production build remain green.
- No contract files change; no deployment or transaction commands run.

## Deployment notes

The server requires a persistent writable SQLite path and HTTPS in deployed environments. Set `VESTROS_API_ORIGIN` for challenge domain binding, `VESTROS_AUTH_CHAIN_ID` for the supported authentication context, and `VESTROS_CIRCLES_FINANCIAL_ENABLED=false`. Static frontend deployments must set `VITE_VESTROS_API_BASE_URL` to the deployed API origin or show the unavailable-backend state.
