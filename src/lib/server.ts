import cluster from 'node:cluster'
import { getHostAddress, parseNumber, resolveDefaultWorkerCount } from './utils.ts'

const DEFAULT_SHUTDOWN_GRACE_MS = 10_000
const DEFAULT_RESTART_WINDOW_MS = 30_000
const DEFAULT_MAX_RESTARTS_PER_WINDOW = 10

export type ClosableServer = {
  close?: ((callback: (error?: unknown) => void) => void) | (() => void | Promise<void>)
}

export type ServerMode = 'development' | 'production' | 'test'
export type ServeContext = Omit<ServeOptions, 'serve'>
export type ServeFunction = (context: Omit<ServeOptions, 'serve'>) => Promise<ClosableServer | void>

export interface ServeOptions {
  serve: ServeFunction
  mode?: ServerMode
  host?: string
  port?: number
  loggerPrefix?: string
  workerCount?: number
  shutdownGraceMs?: number
  restartWindowMs?: number
  maxRestartsPerWindow?: number
}

/** Module shape the CLI loads: `default` must be a `ServeFunction`. */
export type ServeModule = {
  default: ServeFunction
}

export function resolveServerMode(mode?: string): ServerMode {
  const resolved = mode ?? process.env.NODE_ENV
  if (resolved !== 'development' && resolved !== 'production' && resolved !== 'test') {
    throw new Error('Missing or invalid NODE_ENV/mode. Use development, production, or test.')
  }
  return resolved
}

function logBoundUrl(
  loggerPrefix: string,
  host: string | undefined,
  port: number,
  workerSuffix?: string,
) {
  const suffix = workerSuffix ?? ''
  if (!host) {
    console.log(`${loggerPrefix} http://localhost:${port}${suffix}`)
  } else {
    console.log(`${loggerPrefix} http://localhost:${port} (http://${host}:${port})${suffix}`)
  }
}

async function closeServer(server: ClosableServer | void) {
  if (!server?.close) return
  if (server.close.length > 0) {
    await new Promise<void>((resolve, reject) => {
      ;(server.close as (callback: (error?: unknown) => void) => void)((error?: unknown) => {
        if (error) reject(error)
        else resolve()
      })
    })
    return
  }
  await (server.close as () => void | Promise<void>)()
}

/**
 * Runs `options.serve` in the current process, or supervises a cluster when `workerCount > 1`.
 * - **Single worker:** resolves after your `serve` function resolves (e.g. after listen).
 * - **Cluster primary:** resolves after workers are forked and handlers are registered; workers
 *   call `serve` on their own afterward.
 * The promise does not wait for process exit.
 */
export async function runServeFunction(options: ServeOptions): Promise<ServeContext> {
  if (typeof options.serve !== 'function') {
    throw new Error('options.serve must be a function')
  }

  const mode = resolveServerMode(options.mode)
  const host = options.host ?? getHostAddress()
  const port = options.port ?? parseNumber(process.env.PORT) ?? 3000
  const loggerPrefix = options.loggerPrefix ?? '[node-cluster-serve]'
  const shutdownGraceMs = options.shutdownGraceMs ?? DEFAULT_SHUTDOWN_GRACE_MS
  const restartWindowMs = options.restartWindowMs ?? DEFAULT_RESTART_WINDOW_MS
  const maxRestartsPerWindow = options.maxRestartsPerWindow ?? DEFAULT_MAX_RESTARTS_PER_WINDOW
  const workerCount = Math.max(1, options.workerCount ?? resolveDefaultWorkerCount())

  const resolvedContext: ServeContext = {
    mode,
    host,
    port,
    loggerPrefix,
    workerCount,
    shutdownGraceMs,
    restartWindowMs,
    maxRestartsPerWindow,
  }

  async function startWorker() {
    const server = await options.serve(resolvedContext)
    logBoundUrl(
      loggerPrefix,
      host,
      port,
      cluster.isWorker ? ` (worker ${cluster.worker?.id})` : undefined,
    )

    let shuttingDown = false
    const shutdown = async () => {
      if (shuttingDown) return
      shuttingDown = true
      const forceTimeout = setTimeout(() => {
        console.error(`${loggerPrefix} worker forced shutdown timeout reached`)
        process.exit(1)
      }, shutdownGraceMs)

      try {
        await closeServer(server)
        clearTimeout(forceTimeout)
        process.exit(0)
      } catch (error) {
        clearTimeout(forceTimeout)
        console.error(error)
        process.exit(1)
      }
    }

    process.once('SIGTERM', () => void shutdown())
    process.once('SIGINT', () => void shutdown())
  }

  if (workerCount > 1 && cluster.isPrimary) {
    console.log(`${loggerPrefix} starting cluster with ${workerCount} workers`)
    let shuttingDown = false
    let restartTimestamps: number[] = []

    const livingWorkerCount = () =>
      Object.values(cluster.workers ?? {}).filter((w) => w && !w.isDead()).length

    const spawnWorker = () => {
      const now = Date.now()
      restartTimestamps = restartTimestamps.filter((ts) => now - ts < restartWindowMs)
      if (restartTimestamps.length >= maxRestartsPerWindow) {
        console.error(`${loggerPrefix} restart rate exceeded, refusing to fork more workers`)
        if (livingWorkerCount() === 0) {
          console.error(`${loggerPrefix} no workers left; exiting primary`)
          process.exit(1)
        }
        return
      }
      restartTimestamps.push(now)
      cluster.fork()
    }

    for (let i = 0; i < workerCount; i++) {
      spawnWorker()
    }

    cluster.on('exit', (worker, code, signal) => {
      console.error(
        `${loggerPrefix} worker ${worker.process.pid} exited (code=${code} signal=${signal})`,
      )
      if (shuttingDown) {
        if (livingWorkerCount() === 0) {
          process.exit(0)
        }
        return
      }
      spawnWorker()
    })

    const shutdownPrimary = async () => {
      if (shuttingDown) return
      shuttingDown = true
      console.log(`${loggerPrefix} primary shutting down cluster`)

      for (const worker of Object.values(cluster.workers ?? {})) {
        worker?.process.kill('SIGTERM')
      }

      setTimeout(() => {
        for (const worker of Object.values(cluster.workers ?? {})) {
          worker?.process.kill('SIGKILL')
        }
        process.exit(1)
      }, shutdownGraceMs).unref()
    }

    process.once('SIGTERM', () => void shutdownPrimary())
    process.once('SIGINT', () => void shutdownPrimary())
    return resolvedContext
  }

  await startWorker()

  return resolvedContext
}
