import { describe, expect, it } from 'vitest'
import {
  decideUpdateAction,
  fetchServerBuildId,
  parseBuildId,
} from './appUpdate'

const base = {
  currentBuildId: 'old',
  serverBuildId: 'new',
  trigger: 'resume' as const,
  isBusy: false,
  reloadedFor: null,
}

describe('decideUpdateAction', () => {
  it('does nothing when the server build is unknown or the same', () => {
    expect(decideUpdateAction({ ...base, serverBuildId: null })).toBe('none')
    expect(decideUpdateAction({ ...base, serverBuildId: 'old' })).toBe('none')
  })

  it('reloads only when resuming with nothing in progress', () => {
    expect(decideUpdateAction(base)).toBe('reload')
    expect(decideUpdateAction({ ...base, isBusy: true })).toBe('prompt')
    expect(decideUpdateAction({ ...base, trigger: 'interval' })).toBe('prompt')
  })

  it('prompts instead of reloading twice for the same server build', () => {
    expect(decideUpdateAction({ ...base, reloadedFor: 'new' })).toBe('prompt')
    expect(decideUpdateAction({ ...base, reloadedFor: 'older' })).toBe(
      'reload',
    )
  })
})

describe('server build id', () => {
  it('accepts only a non-empty string build id', () => {
    expect(parseBuildId({ buildId: 'abc' })).toBe('abc')
    for (const body of [null, 'abc', {}, { buildId: '' }, { buildId: 1 }]) {
      expect(parseBuildId(body)).toBeNull()
    }
  })

  it('bypasses the HTTP cache and treats failures as unknown', async () => {
    const calls: (RequestInit | undefined)[] = []
    const ok: typeof fetch = async (_url, init) => {
      calls.push(init)
      return new Response(JSON.stringify({ buildId: 'b1' }), { status: 200 })
    }
    expect(await fetchServerBuildId(ok)).toBe('b1')
    expect(calls[0]?.cache).toBe('no-store')

    const html: typeof fetch = async () =>
      new Response('<!doctype html>', { status: 200 })
    expect(await fetchServerBuildId(html)).toBeNull()
    const offline: typeof fetch = async () => {
      throw new TypeError('offline')
    }
    expect(await fetchServerBuildId(offline)).toBeNull()
  })
})
