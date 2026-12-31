import { describe, expect, it } from 'vitest'
import {
  folderSearchText,
  folderSortKey,
} from './folderName'

describe('folder name utilities', () => {
  it('uses only the explicitly stored reading for sort and search', () => {
    expect(folderSortKey('牛乳（通常表記）', 'ぎゅうにゅう')).toBe('ぎゅうにゅう')
    expect(folderSortKey('牛乳（通常表記）', null)).toBe('牛乳（通常表記）')
    expect(folderSearchText('牛乳（通常表記）', 'ぎゅうにゅう')).toBe(
      '牛乳（通常表記） ぎゅうにゅう',
    )
  })
})
