import type { Abi } from 'viem'
import factoryArtifact from '../../contracts/out/CircleFactory.sol/CircleFactory.json'
import vaultArtifact from '../../contracts/out/CircleVault.sol/CircleVault.json'
import policyArtifact from '../../contracts/out/CircleApprovalPolicy.sol/CircleApprovalPolicy.json'

export const CIRCLE_FACTORY_ABI = factoryArtifact.abi as Abi
export const CIRCLE_VAULT_ABI = vaultArtifact.abi as Abi
export const CIRCLE_POLICY_ABI = policyArtifact.abi as Abi
