export function circleFinancialWritesEnabled(): boolean {
  // Phase 2B.1 has no financial route. Keep this fail-closed until a later
  // milestone adds a separately reviewed activation protocol.
  return false
}

export function rejectCircleFinancialWrite(): Response {
  return Response.json({ error: 'Circle financial operations are disabled.', code: 'CIRCLES_FINANCIAL_DISABLED' }, { status: 403 })
}
