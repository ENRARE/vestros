export interface CircleWriteGateInput {
  financialFlag: boolean
  configured: boolean
  correctChain: boolean
  authorized: boolean
}

/** Deliberately remains false in this phase, even if a caller passes all gates. */
export function canEnableCircleWrites(input: CircleWriteGateInput): boolean {
  return input.financialFlag && input.configured && input.correctChain && input.authorized
}
