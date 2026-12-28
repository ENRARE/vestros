import assert from 'node:assert/strict'
import test from 'node:test'
import { clearCircleDraft, loadCircleDraft, saveCircleDraft } from './circleDraft.ts'
import { DEFAULT_CIRCLE_DRAFT } from './circleValidation.ts'

function storage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) } as unknown as Storage
}

void test('persists drafts locally without implying an onchain circle', () => {
  const local = storage()
  saveCircleDraft({ ...DEFAULT_CIRCLE_DRAFT, name: 'Local draft' }, local)
  assert.equal(loadCircleDraft(local).name, 'Local draft')
  clearCircleDraft(local)
  assert.equal(loadCircleDraft(local).name, '')
})
