import { expect, test, type Page } from '@playwright/test'

const wallets = [1, 2, 3, 4, 5].map((value) => `0x${value.toString(16).padStart(40, '0')}`)
const agreement = {
  draftId: 'draft-qa', version: 1, draftVersion: 1, currentDraftVersion: 1, hash: `0x${'1'.repeat(64)}`, canonicalJson: '{}',
  agreement: {
    schemaVersion: 1, chainId: 5042002, usdcAddress: '0x3600000000000000000000000000000000000000', creatorAddress: wallets[0], name: 'QA Circle', description: 'Read-only fixture', members: wallets, rotationRecipients: wallets, contributionAmountRaw: '25000000', cadence: 'weekly', cadenceSeconds: 604800, startAt: 4102444800, contributionDeadlineOffsetSeconds: 86400, payoutDeadlineOffsetSeconds: 172800,
    rounds: wallets.map((recipient, roundIndex) => ({ roundIndex, recipient, contributionAmountRaw: '25000000', expectedTotalPayoutRaw: '125000000', contributionDeadline: 4102531200 + roundIndex * 604800, payoutDeadline: 4102617600 + roundIndex * 604800, signerThreshold: 2, signerCount: 3, recoveryEligibility: { underfunded: 'after-contribution-deadline', fullyFunded: 'after-payout-deadline-plus-grace', gracePeriodSeconds: 259200 } })),
    signerRoles: wallets.slice(0, 3).map((address) => ({ address, role: 'payout-approver' })), threshold: 2, settlementMode: 'protected', proposalLifetimeSeconds: 604800, recoveryTerms: { gracePeriodSeconds: 259200, underfundedEligibility: 'after-contribution-deadline', fullyFundedEligibility: 'after-payout-deadline-plus-grace', refundEntitlement: 'caller-unrefunded-contribution' },
  },
  compatibility: { ok: true, errors: [], warnings: [{ code: 'EXPLICIT_TIMESTAMP_ONLY', message: 'Cadence is represented by explicit timestamps.', severity: 'warning' }], unsupportedSemantics: ['member enumeration is not exposed by the frozen vault ABI'], config: { creator: wallets[0], members: wallets, signers: wallets.slice(0, 3), threshold: 2, settlementMode: 1, contributionAmountRaw: '25000000', roundContributionDeadlines: [], roundPayoutDeadlines: [], roundCount: 5, roundRecipients: wallets, roundPayoutsRaw: ['125000000', '125000000', '125000000', '125000000', '125000000'], proposalLifetimeSeconds: 604800, termsHash: `0x${'2'.repeat(64)}` } },
  readiness: { status: 'awaiting_acceptance', ready: false, currentVersion: 1, agreementHash: `0x${'1'.repeat(64)}`, draftVersion: 1, agreementDraftVersion: 1, allMembersAccepted: false, allSignersAccepted: false, participants: wallets.map((address) => ({ address, roles: ['member'], accepted: false, acceptedAt: null, invitationStatus: 'pending' })), errors: [], warnings: [] },
}

const draft = { id: 'draft-qa', ownerAddress: wallets[0], name: 'QA Circle', description: 'Read-only fixture', circleType: 'rotating', visibility: 'invite-only', memberLimit: 5, contributionAmount: '25', frequency: 'weekly', startDate: '2100-01-01', contributionDeadlineDays: 1, payoutDeadlineDays: 2, settlementMode: 'protected', threshold: 2, members: wallets, signers: wallets.slice(0, 3), status: 'draft', version: 1, createdAt: 1, updatedAt: 1 }

async function mockCircleApi(page: Page) {
  await page.addInitScript(() => localStorage.setItem('vestros_token', 'qa-token'))
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/auth/session')) return route.fulfill({ json: { address: wallets[0] } })
    if (url.pathname.endsWith('/drafts/draft-qa')) return route.fulfill({ json: draft })
    if (url.pathname.endsWith('/invitations')) return route.fulfill({ json: [] })
    if (url.pathname.endsWith('/agreement')) return route.fulfill({ json: agreement })
    if (url.pathname.endsWith('/backend-status')) return route.fulfill({ json: { available: true, financialWritesEnabled: false, capabilities: { drafts: true, invitations: true, indexing: true, notifications: false } } })
    return route.fulfill({ json: {} })
  })
}

test.describe('Circles Phase 2C.4 read-only browser QA', () => {
  test('shows the five-member draft preflight and keeps activation blocked', async ({ page }) => {
    await mockCircleApi(page)
    await page.goto('/circles/drafts/draft-qa')
    await expect(page.getByRole('heading', { name: 'Read-only activation preflight' })).toBeVisible()
    await expect(page.getByText('Financial operations are disabled')).toBeVisible()
    await expect(page.getByText('Factory termsHash')).toBeVisible()
    await expect(page.getByText('Activation remains blocked')).toBeVisible()
    await expect(page.getByText('No financial action is available.')).toBeVisible()
  })

  test('shows the disabled create action in the review step', async ({ page }) => {
    await mockCircleApi(page)
    await page.goto('/circles/new')
    await expect(page.getByRole('heading', { name: 'Create a circle' })).toBeVisible()
    for (let step = 0; step < 4; step += 1) await page.getByRole('button', { name: /Continue/ }).click()
    await expect(page.getByRole('button', { name: 'Create circle (disabled)' })).toBeDisabled()
  })

  test('keeps an activity timeline read-only and exposes synchronization status', async ({ page }) => {
    await mockCircleApi(page)
    await page.route('**/api/circles/0x0000000000000000000000000000000000000009/onchain-events**', route => route.fulfill({ json: { records: [], hasMore: false, source: 'onchain', chainId: 5042002, vaultAddress: wallets[0] } }))
    await page.route('**/api/circles/0x0000000000000000000000000000000000000009/sync**', route => route.fulfill({ json: { stale: false, headBlock: '10', nextBlock: '10', lag: '0' } }))
    await page.goto('/circles/0x0000000000000000000000000000000000000009?tab=activity')
    await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
    await expect(page.getByText('No indexed activity')).toBeVisible()
    await expect(page.getByLabel('Activity filter')).toBeVisible()
  })
})
