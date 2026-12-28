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

async function installWalletMock(page: Page, address: string) {
  await page.addInitScript(({ walletAddress, chainId }) => {
    const listeners: Record<string, Array<(...args: unknown[]) => void>> = {}
    const provider = {
      isMetaMask: true,
      request: async ({ method }: { method: string }) => {
        if (method === 'eth_chainId') return chainId
        if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [walletAddress]
        if (method === 'wallet_switchEthereumChain') return null
        if (method === 'personal_sign') return `0x${'11'.repeat(65)}`
        return null
      },
      on: (event: string, handler: (...args: unknown[]) => void) => { listeners[event] = [...(listeners[event] ?? []), handler]; return provider },
      removeListener: (event: string, handler: (...args: unknown[]) => void) => { listeners[event] = (listeners[event] ?? []).filter((entry) => entry !== handler); return provider },
    }
    Object.defineProperty(window, 'ethereum', { configurable: true, value: provider })
  }, { walletAddress: address, chainId: '0x4cef52' })
}

async function mockCircleApi(page: Page, agreementResponse = agreement) {
  await page.addInitScript((address) => { localStorage.setItem('vestros_token', 'qa-token'); localStorage.setItem('vestros_address', address) }, wallets[0])
  await installWalletMock(page, wallets[0])
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/auth/session')) return route.fulfill({ json: { address: wallets[0] } })
    if (url.pathname.endsWith('/drafts/draft-qa')) return route.fulfill({ json: draft })
    if (url.pathname.endsWith('/invitations')) return route.fulfill({ json: [] })
    if (url.pathname.endsWith('/agreement')) return route.fulfill({ json: agreementResponse })
    if (url.pathname.endsWith('/backend-status')) return route.fulfill({ json: { available: true, financialWritesEnabled: false, capabilities: { drafts: true, invitations: true, indexing: true, notifications: false } } })
    return route.fulfill({ json: {} })
  })
}

async function mockInvitationApi(page: Page, sessionAddress: string, acceptResult: 'accepted' | 'forbidden') {
  await page.addInitScript((address) => { localStorage.setItem('vestros_token', 'qa-token'); localStorage.setItem('vestros_address', address) }, sessionAddress)
  await installWalletMock(page, sessionAddress)
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/auth/session')) return route.fulfill({ json: { address: sessionAddress } })
    if (url.pathname.endsWith('/preview')) return route.fulfill({ json: { invitationId: 'inv-qa', status: 'pending', proposedRole: 'member', draftVersion: 1, expiresAt: 4102444800, terms: { name: 'QA Circle', description: 'Exact-wallet invitation', contributionAmount: '25', frequency: 'weekly', memberLimit: 5, threshold: 2 }, walletBinding: `Bound to ${wallets[1]}` } })
    if (url.pathname.endsWith('/accept')) {
      if (acceptResult === 'accepted') return route.fulfill({ json: { status: 'accepted', draftVersion: 1 } })
      return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Invitation is bound to another wallet.' }) })
    }
    return route.fulfill({ json: {} })
  })
}

async function connectMockWallet(page: Page) {
  await page.getByRole('button', { name: 'Connect wallet' }).first().click()
  await page.getByText('Browser Wallet', { exact: true }).click()
  await page.waitForTimeout(500)
}

test.describe('Circles Phase 2C.4 read-only browser QA', () => {
  test('shows the five-member draft preflight and keeps activation blocked', async ({ page }) => {
    await mockCircleApi(page)
    await page.goto('/circles/drafts/draft-qa')
    await connectMockWallet(page)
    await expect(page.getByRole('heading', { name: 'Read-only activation preflight' })).toBeVisible()
    await expect(page.getByText('Financial operations are disabled')).toBeVisible()
    await expect(page.getByText('Factory termsHash', { exact: true })).toBeVisible()
    await expect(page.getByText('Activation remains blocked')).toBeVisible()
    await expect(page.getByText('No financial action is available.')).toBeVisible()
    await expect(page.getByRole('button', { name: /activate|fund|payout|approve/i })).toHaveCount(0)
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
    await page.getByRole('button', { name: 'activity' }).click()
    await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
    await expect(page.getByText('No indexed activity')).toBeVisible()
    await expect(page.getByLabel('Activity filter')).toBeVisible()
  })

  test('persists a creator draft through a browser refresh', async ({ page }) => {
    await mockCircleApi(page)
    await page.goto('/circles/new')
    await page.getByLabel('Circle name').fill('Refresh-safe Circle')
    await page.reload()
    await expect(page.getByLabel('Circle name')).toHaveValue('Refresh-safe Circle')
  })

  test('keeps the creation form usable on a mobile viewport without browser errors', async ({ page }) => {
    const browserErrors: string[] = []
    page.on('pageerror', (error) => browserErrors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') browserErrors.push(message.text()) })
    await page.setViewportSize({ width: 375, height: 812 })
    await mockCircleApi(page)
    await page.goto('/circles/new')
    await expect(page.getByRole('heading', { name: 'Create a circle' })).toBeVisible()
    await expect(page.getByLabel('Circle name')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible()
    expect(browserErrors).toEqual([])
  })

  test('accepts an exact-wallet invitation with a controlled wallet mock', async ({ page }) => {
    await mockInvitationApi(page, wallets[1], 'accepted')
    await page.goto('/circles/invite/qa-token')
    await connectMockWallet(page)
    await page.getByRole('button', { name: 'Accept participation' }).click()
    await expect(page.getByText('Participation intention: accepted')).toBeVisible()
    await expect(page.getByText('Accepting does not transfer USDC or create onchain membership.')).toBeVisible()
  })

  test('rejects a forwarded invitation when the connected wallet is different', async ({ page }) => {
    await mockInvitationApi(page, wallets[2], 'forbidden')
    await page.goto('/circles/invite/qa-token')
    await connectMockWallet(page)
    await page.getByRole('button', { name: 'Accept participation' }).click()
    await expect(page.getByRole('alert')).toContainText('Invitation is bound to another wallet.')
    await expect(page.getByText('Participation intention: accepted')).toHaveCount(0)
  })

  test('surfaces stale agreement acceptance as a preflight blocker', async ({ page }) => {
    const staleAgreement = { ...agreement, readiness: { ...agreement.readiness, status: 'stale', ready: false, agreementDraftVersion: 0, errors: [{ code: 'STALE_AGREEMENT', message: 'The acceptance snapshot is stale.', severity: 'error' }] } }
    await mockCircleApi(page, staleAgreement)
    await page.goto('/circles/drafts/draft-qa')
    await connectMockWallet(page)
    await expect(page.getByText('The acceptance snapshot is stale relative to the current draft and must be regenerated.')).toBeVisible()
  })
})
