import { beforeEach, describe, expect, it, vi } from 'vitest'

/** A pretend computer that needs cost(resolution) milliseconds per frame and shows 60 a second at most. */
async function run(cost: (resolution: number) => number, seconds: number) {
  const { pace, frameStarts, frameEnds } = await import('./pace')
  let now = 1000
  const seen: number[] = []
  for (let t = 0; t < seconds * 60; t++) {
    frameStarts(now)
    frameEnds(now + 1, 'test')
    now += Math.max(1, Math.ceil(cost(pace.resolution) / 16.7)) * 16.7
    seen.push(pace.resolution)
  }
  return { pace, seen }
}

describe('pace', () => {
  beforeEach(() => vi.resetModules())

  it('stays at full resolution on a fast computer', async () => {
    const { pace } = await run(() => 8, 20)
    expect(pace.resolution).toBe(1)
    expect(pace.freezes).toHaveLength(0)
  })

  it('finds a resolution that a slower computer can keep up with, and stays there', async () => {
    const { pace, seen } = await run((r) => 24 * r * r, 60)
    expect(24 * pace.resolution ** 2).toBeLessThan(16.7)
    const later = seen.slice(-20 * 60)
    expect(Math.max(...later) - Math.min(...later)).toBeLessThan(0.11)
  })

  it('says so when nothing helps', async () => {
    const { pace } = await run(() => 60, 20)
    expect(pace.struggling).toBe(true)
  })

  it('writes a freeze down', async () => {
    let frame = 0
    const { pace } = await run(() => (++frame === 300 ? 200 : 8), 10)
    expect(pace.freezes).toHaveLength(1)
    expect(pace.freezes[0].length).toBeGreaterThan(150)
  })
})
