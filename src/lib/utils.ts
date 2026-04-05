import os from 'node:os'
import { pathToFileURL } from 'node:url'

export function parseNumber(raw?: string): number | undefined {
  if (raw == null) return undefined
  let value = Number(raw)
  return Number.isFinite(value) ? value : undefined
}

export function parseCliNumberArg(name: string, value?: string): number | undefined {
  if (value == null || value === '') return undefined
  let parsed = Number(value)
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid --${name} value: "${value}". Expected a number.`)
  }
  return parsed
}

export function parseCliIntegerArg(name: string, value?: string): number | undefined {
  let parsed = parseCliNumberArg(name, value)
  if (parsed == null) return undefined
  if (!Number.isInteger(parsed)) {
    throw new Error(`Invalid --${name} value: "${value}". Expected an integer.`)
  }
  return parsed
}

export function parseCliMinIntArg(
  name: string,
  value: string | undefined,
  min: number,
): number | undefined {
  let parsed = parseCliIntegerArg(name, value)
  if (parsed == null) return undefined
  if (parsed < min) {
    throw new Error(`Invalid --${name} value: "${value}". Expected an integer >= ${min}.`)
  }
  return parsed
}

export function parseCliPortArg(value?: string): number | undefined {
  let parsed = parseCliMinIntArg('port', value, 1)
  if (parsed == null) return undefined
  if (parsed > 65535) {
    throw new Error(`Invalid --port value: "${value}". Expected an integer <= 65535.`)
  }
  return parsed
}

export function resolveServerModuleFileUrl(input: string | URL): URL {
  let url: URL
  if (input instanceof URL) {
    url = input
  } else if (input.startsWith('file:')) {
    url = new URL(input)
  } else if (input.startsWith('/')) {
    url = pathToFileURL(input)
  } else {
    url = new URL(input, pathToFileURL(`${process.cwd()}/`))
  }

  if (url.protocol !== 'file:') {
    throw new Error(
      `Module path must resolve to a file: URL (got ${url.protocol}). Remote URLs are not supported.`,
    )
  }
  return url
}

export function getHostAddress(): string | undefined {
  if (process.env.HOST) return process.env.HOST
  return Object.values(os.networkInterfaces())
    .flat()
    .find((ip) => String(ip?.family).includes('4') && !ip?.internal)?.address
}

export function resolveDefaultWorkerCount(): number {
  return Math.max(
    1,
    parseNumber(process.env.WORKER_COUNT) ?? parseNumber(process.env.WEB_CONCURRENCY) ?? 1,
  )
}
