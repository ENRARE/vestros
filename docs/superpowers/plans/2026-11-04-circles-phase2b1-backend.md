# Vestros Circles Phase 2B.1 Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add unified Vestros authentication compatibility, persistent Circle drafts, typed owner-authorized API routes, and explicit backend availability while keeping all Circle financial operations disabled.

**Architecture:** Extend `server/auth.ts`, `server/db.ts`, and `server/rate-limit.ts`; add focused Circle validation/storage/routes modules; add a separate v2 auth route without breaking existing GrantHub auth; add a frontend Circle API client and backend-status model. No contracts or deployment code changes.

**Spec:** `docs/superpowers/specs/2026-11-04-circles-phase2b1-design.md`

## Task 1 — Shared validation and database migration

Files: `server/circlesValidation.ts`, `server/circlesValidation.test.ts`, `server/circlesStorage.ts`, `server/circlesStorage.test.ts`, `server/db.ts`, `server/db-migration.test.ts`.

- Write failing tests for address normalization, strict-majority signer presets, six-decimal amounts, deadline ordering, bounded fields, and rejection of unsupported status/vault fields.
- Write failing storage tests for create/list/update/delete, owner isolation, idempotency, optimistic version conflicts, and additive migration v7.
- Implement typed DTOs, SQLite schema, transactional mutations, and owner-scoped queries.
- Verify with Bun tests and existing database migration tests.

## Task 2 — Versioned reusable wallet authentication

Files: `server/auth.ts`, `server/routes/auth.ts`, `server/rate-limit.ts`, `server/auth-v2.test.ts`, `server/routes/auth.test.ts`.

- Write failing tests for challenge fields, expiration, invalid signature, nonce replay, purpose mismatch, chain mismatch, and legacy auth compatibility.
- Add v2 nonce columns/table migration as additive schema support, reusable challenge construction, and `verify-v2` routes.
- Keep legacy endpoints and existing bearer sessions unchanged.
- Add logout/session expiration behavior only where compatible with current tokens.

## Task 3 — Circle draft API and financial guard

Files: `server/routes/circles.ts`, `server/circleFinancialPolicy.ts`, tests, `server/index.ts`.

- Write failing route tests for unauthenticated access, owner isolation, structured errors, rate limits, idempotent create, version conflict, and deletion audit logging.
- Implement `GET /api/circles/backend-status` and owned draft CRUD routes.
- Derive owner from bearer session, validate all input server-side, and reject any future financial operation unless server config explicitly enables it; keep the default disabled.
- Register routes before fallback response and preserve existing dispatch order.

## Task 4 — Explicit frontend API boundary

Files: `src/circles/circleApi.ts`, `src/circles/circleApi.test.ts`, `src/circles/circleBackend.ts`, `.env.example`.

- Write failing tests for JSON content-type enforcement, SPA HTML rejection, network failure, configured/unconfigured base URL, and bearer attachment.
- Implement typed fetch wrappers and backend status states. Do not silently treat local draft persistence as server persistence.
- Do not yet wire the full wizard; expose the client boundary for Phase 2B.2 integration.

## Task 5 — Regression verification and documentation

Files: `docs/superpowers/plans/2026-11-04-circles-phase2b1-backend.md` and relevant tests only.

- Run Circle tests, server tests, database tests, typecheck, targeted lint, and production build.
- Confirm no Solidity files changed and no deployment/broadcast command ran.
- Record remaining Phase 2B.2 requirements: invitations, acceptance intentions, member administration, and UI integration.

## Acceptance criteria

- New v2 authentication is independently testable and does not invalidate existing sessions.
- Circle drafts persist in the existing SQLite database and are inaccessible across wallet owners.
- All mutations are rate-limited, validated, auditable where sensitive, and idempotent where specified.
- Static frontend deployments receive an explicit unavailable-backend state for missing or HTML fallback APIs.
- `VITE_CIRCLES_FINANCIAL=false` and server-side financial policy both remain disabled.
- Existing Vesting, GrantHub, Treasury, Analytics, and wallet tests/build remain green.
