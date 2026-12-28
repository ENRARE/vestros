# Vestros Circles Phase 2B.2 Invitations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Implement secure exact-wallet Circle invitations, proposed-member management, agreement-version acceptance, and authenticated frontend coordination without enabling financial operations.

**Spec:** `docs/superpowers/specs/2026-11-04-circles-phase2b2-invitations-design.md`

## Task 1 — Invitation schema, canonical terms, and storage

Add migration v9, canonical material-term hashing, invitation/member/activity models, secure token hashing, and transactional state transitions. Test uniqueness, token non-storage, capacity, replay, expiration, revocation, stale versions, and concurrent acceptance.

## Task 2 — Typed invitation APIs

Add owner-only invitation management, minimum preview, exact-wallet accept/decline, role updates, and proposed-member retrieval. Add rate limits, idempotency, audit events, and structured errors. Test cross-wallet authorization and financial-disabled boundaries.

## Task 3 — Authenticated frontend synchronization

Add V2 auth client/session hook, backend draft loading/saving, explicit migration from local draft storage, and session/account mismatch handling. Never silently fall back to local success.

## Task 4 — Creator and invitee interfaces

Add creator invitation controls and members workspace, token-link copy behavior, invitation preview route, authenticated acceptance/decline flow, state labels, and agreement-version review messaging. Keep proposed roles visibly offchain.

## Task 5 — Verification

Run invitation/server/frontend tests, existing regressions, typecheck, targeted lint, build, and diff checks. Do not claim browser QA unless a browser session is actually used.

## Non-goals

No event indexer, notifications, financial writes, contract modification, deployment, transaction broadcast, or automatic commit/push.
