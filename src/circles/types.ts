import type { Address } from 'viem'

export interface CircleFactorySummary {
  factory: Address
  circleCount: bigint
  usdc: Address
}

export interface CircleVaultSummary {
  vault: Address
  circleId: bigint
  creator: Address
  policy: Address
  status: number
  settlementMode: number
  currentRoundId: bigint
  contributionAmount: bigint
  totalDeposited: bigint
  totalEscrowed: bigint
  totalPaid: bigint
  totalRefunded: bigint
}

export const CIRCLE_STATUS_LABELS: Record<number, string> = {
  0: 'Draft',
  1: 'Active',
  2: 'Paused',
  3: 'Completed',
  4: 'Cancelled',
  5: 'Terminated',
}

export const SETTLEMENT_MODE_LABELS: Record<number, string> = {
  0: 'Automatic rotation',
  1: 'Signer-approved payout',
}
