import factoryArtifact from '../contracts/out/CircleFactory.sol/CircleFactory.json'
import vaultArtifact from '../contracts/out/CircleVault.sol/CircleVault.json'
import policyArtifact from '../contracts/out/CircleApprovalPolicy.sol/CircleApprovalPolicy.json'
import { decodeEventLog, encodeEventTopics, type Abi, type Log } from 'viem'
import type { CircleSourceKind } from './circleIndexStorage.ts'

export type CircleEventClassification = 'registration' | 'lifecycle' | 'governance' | 'approval' | 'contribution' | 'payout' | 'recovery' | 'refund' | 'metadata'

export interface CircleEventDefinition {
  name: string
  sourceKind: CircleSourceKind
  abi: Abi[number]
  topic: string
  classification: CircleEventClassification
}

const classification: Record<string, CircleEventClassification> = {
  CircleCreated: 'registration', CircleActivated: 'lifecycle', CircleCancelled: 'lifecycle', CircleTerminated: 'lifecycle',
  ContributionReceived: 'contribution', ContributionRefunded: 'refund', MemberInvited: 'lifecycle', MetadataHashUpdated: 'metadata',
  PayoutExecuted: 'payout', PayoutExpired: 'payout', PayoutProposalInvalidated: 'payout', PayoutProposed: 'payout',
  RoundRecoveryActivated: 'recovery', RoundRecoveryEligible: 'recovery', RoundTerminated: 'lifecycle', TermsAccepted: 'lifecycle',
  GovernanceProposalApproved: 'approval', GovernanceProposalExecuted: 'governance', GovernanceProposalInvalidated: 'governance', GovernanceProposalProposed: 'governance',
  PayoutApproved: 'approval', SignerSetApproved: 'approval', SignerSetExecuted: 'governance', SignerSetProposed: 'governance',
}

function definitions(abi: Abi, sourceKind: CircleSourceKind): CircleEventDefinition[] {
  return abi.filter(item => item.type === 'event').map(item => {
    const event = item as Extract<Abi[number], { type: 'event' }>
    const topic = encodeEventTopics({ abi: [event] as Abi, eventName: event.name as never })[0]
    return { name: event.name, sourceKind, abi: event, topic, classification: classification[event.name] }
  })
}

export const CIRCLE_EVENT_INVENTORY: CircleEventDefinition[] = [
  ...definitions(factoryArtifact.abi as Abi, 'factory'),
  ...definitions(vaultArtifact.abi as Abi, 'vault'),
  ...definitions(policyArtifact.abi as Abi, 'policy'),
]

const BY_TOPIC = new Map<string, CircleEventDefinition[]>()
for (const event of CIRCLE_EVENT_INVENTORY) BY_TOPIC.set(event.topic, [...(BY_TOPIC.get(event.topic) ?? []), event])
const BY_NAME = new Map(CIRCLE_EVENT_INVENTORY.map(event => [event.name, event]))

export interface DecodedCircleLog {
  eventName: string
  sourceKind: CircleSourceKind
  classification: CircleEventClassification
  eventTopic: string
  args: Record<string, unknown>
  log: Log
}

export function circleEventClassification(name: string): CircleEventClassification | undefined {
  return BY_NAME.get(name)?.classification
}

export function decodeCircleLog(log: Log, sourceKind?: CircleSourceKind): DecodedCircleLog | null {
  const topic = log.topics[0]
  if (!topic) return null
  const definition = BY_TOPIC.get(topic)?.find(item => sourceKind == null || item.sourceKind === sourceKind)
  if (!definition) return null
  try {
    const decoded = decodeEventLog({ abi: [definition.abi] as Abi, data: log.data, topics: log.topics })
    return {
      eventName: definition.name,
      sourceKind: definition.sourceKind,
      classification: definition.classification,
      eventTopic: topic,
      args: decoded.args as Record<string, unknown>,
      log,
    }
  } catch {
    return null
  }
}
