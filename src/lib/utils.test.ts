import os from 'node:os'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getHostAddress,
  parseCliMinIntArg,
  parseCliPortArg,
  parseNumber,
  resolveDefaultWorkerCount,
  resolveServerModuleFileUrl,
} from './utils.ts'

const originalEnv = { ...process.env }

afterEach(() => {
  vi.restoreAllMocks()
  process.env = { ...originalEnv }
})

describe('parseNumber', () => {
  it('parses finite numbers', () => {
    expect(parseNumber('42')).toBe(42)
    expect(parseNumber('3.14')).toBe(3.14)
  })

  it('returns undefined for missing and invalid values', () => {
    expect(parseNumber()).toBeUndefined()
    expect(parseNumber('abc')).toBeUndefined()
    expect(parseNumber('Infinity')).toBeUndefined()
  })
})

describe('parseCliMinIntArg', () => {
  it('returns undefined when value is not provided', () => {
    expect(parseCliMinIntArg('workerCount', undefined, 1)).toBeUndefined()
  })

  it('parses valid integer', () => {
    expect(parseCliMinIntArg('workerCount', '4', 1)).toBe(4)
  })

  it('throws for non-integer or too-small values', () => {
    expect(() => parseCliMinIntArg('workerCount', '1.5', 1)).toThrow('Expected an integer')
    expect(() => parseCliMinIntArg('workerCount', '0', 1)).toThrow('Expected an integer >= 1')
  })
})

describe('parseCliPortArg', () => {
  it('accepts valid port range', () => {
    expect(parseCliPortArg('1')).toBe(1)
    expect(parseCliPortArg('65535')).toBe(65535)
  })

  it('rejects invalid ports', () => {
    expect(() => parseCliPortArg('0')).toThrow('Expected an integer >= 1')
    expect(() => parseCliPortArg('65536')).toThrow('Expected an integer <= 65535')
  })
})

describe('resolveServerModuleFileUrl', () => {
  it('resolves relative paths to file URLs', () => {
    let url = resolveServerModuleFileUrl('./build/server/index.js')
    expect(url.protocol).toBe('file:')
  })

  it('rejects non-file protocols', () => {
    expect(() => resolveServerModuleFileUrl('https://example.com/server.mjs')).toThrow(
      'Module path must resolve to a file: URL',
    )
  })
})

describe('getHostAddress', () => {
  it('prefers HOST env when present', () => {
    process.env.HOST = '127.0.0.1'
    expect(getHostAddress()).toBe('127.0.0.1')
  })

  it('falls back to first non-internal IPv4 interface', () => {
    delete process.env.HOST
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      lo0: [
        {
          address: '127.0.0.1',
          family: 'IPv4',
          internal: true,
          cidr: null,
          netmask: '',
          mac: '00:00:00:00:00:00',
        },
      ],
      en0: [
        {
          address: '192.168.1.10',
          family: 'IPv4',
          internal: false,
          cidr: null,
          netmask: '',
          mac: '00:00:00:00:00:01',
        },
      ],
    })
    expect(getHostAddress()).toBe('192.168.1.10')
  })
})

describe('resolveDefaultWorkerCount', () => {
  it('uses WORKER_COUNT first, then WEB_CONCURRENCY, then 1', () => {
    process.env.WORKER_COUNT = '6'
    process.env.WEB_CONCURRENCY = '4'
    expect(resolveDefaultWorkerCount()).toBe(6)

    delete process.env.WORKER_COUNT
    expect(resolveDefaultWorkerCount()).toBe(4)

    delete process.env.WEB_CONCURRENCY
    expect(resolveDefaultWorkerCount()).toBe(1)
  })
})
