import { describe, expect, it } from 'vitest'
import { MAX_COUNTS, SAMPLE_RATE, createCounters, platformFor } from '../../src/app/counters.ts'

describe('the usage counters (docs/MOBILE-BLUEPRINT.md §5.14)', () => {
  it('send one visit’s counts together, with the platform and nothing else', () => {
    const sent: string[] = []
    const counters = createCounters({ sampled: true, platform: 'app-android', send: (body) => sent.push(body) })
    counters.count('tutorial-started')
    counters.count('computer-game-started')
    counters.count('computer-game-started')
    expect(sent).toEqual([])
    counters.flush()
    expect(sent).toEqual(['{"e":["tutorial-started","computer-game-started","computer-game-started"],"p":"app-android"}'])
    // Nothing new, nothing sent; later counts leave in the next message.
    counters.flush()
    counters.count('tutorial-completed')
    counters.flush()
    expect(sent).toHaveLength(2)
    expect(sent[1]).toBe('{"e":["tutorial-completed"],"p":"app-android"}')
  })

  it('send nothing at all from the visits that weren’t chosen', () => {
    const sent: string[] = []
    const counters = createCounters({ sampled: false, platform: 'web', send: (body) => sent.push(body) })
    counters.count('online-game-started')
    counters.flush()
    expect(sent).toEqual([])
    expect(SAMPLE_RATE).toBe(0.25)
  })

  it('keep a message within what the server accepts', () => {
    const sent: string[] = []
    const counters = createCounters({ sampled: true, platform: 'web', send: (body) => sent.push(body) })
    for (let i = 0; i < 30; i++) counters.count('friend-game-started')
    counters.flush()
    expect((JSON.parse(sent[0] ?? '{}') as { e: string[] }).e).toHaveLength(MAX_COUNTS)
  })

  it('tell the website from the Android app', () => {
    const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Chrome/145.0 Mobile Safari/537.36'
    expect(platformFor(false, android)).toBe('web')
    expect(platformFor(true, android)).toBe('app-android')
    expect(platformFor(true, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15')).toBe('app-ios')
  })

  it('count nothing where no game server is set (local development and these tests)', async () => {
    const { count } = await import('../../src/app/counters.ts')
    expect(() => count('tutorial-started')).not.toThrow()
  })
})
