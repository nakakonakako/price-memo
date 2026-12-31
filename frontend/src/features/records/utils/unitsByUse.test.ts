import { describe, expect, it } from 'vitest'
import { unitsByUse } from './unitPrice'

const rows = (...units: string[]) => units.map((unit) => ({ unit }))

describe('unitsByUse', () => {
  it('orders units by how often they are used', () => {
    expect(unitsByUse(rows('g', '個', '個', ' ', 'ml'))).toEqual([
      '個',
      'g',
      'ml',
    ])
  })

  it('prefers the one that comes first on a tie, and is empty without records', () => {
    expect(unitsByUse(rows('ml', 'g', 'g', 'ml'))).toEqual(['ml', 'g'])
    expect(unitsByUse([])).toEqual([])
  })
})
