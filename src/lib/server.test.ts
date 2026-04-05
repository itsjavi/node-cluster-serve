import { describe, expect, it } from 'vitest'
import { resolveServerMode, runServeFunction, type ServeFunction } from './server.ts'

describe('resolveServerMode', () => {
  it('accepts allowed modes', () => {
    expect(resolveServerMode('development')).toBe('development')
    expect(resolveServerMode('production')).toBe('production')
    expect(resolveServerMode('test')).toBe('test')
  })

  it('throws for invalid mode', () => {
    expect(() => resolveServerMode('staging')).toThrow(
      'Missing or invalid NODE_ENV/mode. Use development, production, or test.',
    )
  })
})

describe('runServeFunction validation', () => {
  it('rejects non-function serve', async () => {
    await expect(
      runServeFunction({
        serve: 42 as unknown as ServeFunction,
        mode: 'production',
        host: '127.0.0.1',
        port: 3000,
      }),
    ).rejects.toThrow('options.serve must be a function')
  })
})
