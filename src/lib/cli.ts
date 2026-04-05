import { defineCommand } from 'citty'
import {
  runServeFunction,
  type ServeFunction,
  type ServeModule,
  type ServerMode,
} from './server.ts'
import { parseCliMinIntArg, parseCliPortArg, resolveServerModuleFileUrl } from './utils.ts'

export const nodeClusterServeCommand = defineCommand({
  meta: {
    name: 'node-cluster-serve',
    description: 'Run a server module in single-process or cluster mode.',
  },
  args: {
    serverModuleFile: {
      type: 'positional',
      description: 'Path or file URL to a server module that exports a default serve function.',
      required: true,
      valueHint: 'file',
    },
    mode: {
      type: 'enum',
      description: 'Server mode (defaults to NODE_ENV).',
      options: ['development', 'production', 'test'],
    },
    host: {
      type: 'string',
      description: 'Host to bind to (defaults to HOST or first local IPv4).',
    },
    port: {
      type: 'string',
      description: 'Port to bind to (defaults to PORT or 3000).',
      valueHint: 'number',
    },
    loggerPrefix: {
      type: 'string',
      description: 'Log prefix for startup and lifecycle messages.',
    },
    workerCount: {
      type: 'string',
      description: 'Server worker count (defaults to WORKER_COUNT, WEB_CONCURRENCY or 1).',
      valueHint: 'number',
    },
    shutdownGraceMs: {
      type: 'string',
      description: 'Graceful shutdown timeout in milliseconds.',
      valueHint: 'number',
    },
    restartWindowMs: {
      type: 'string',
      description: 'Crash restart accounting window in milliseconds.',
      valueHint: 'number',
    },
    maxRestartsPerWindow: {
      type: 'string',
      description: 'Maximum worker restarts allowed per restart window.',
      valueHint: 'number',
    },
  },
  async run({ args }) {
    const moduleUrl = resolveServerModuleFileUrl(String(args.serverModuleFile))
    const mod = (await import(moduleUrl.href)) as ServeModule
    const serve = mod.default
    if (typeof serve !== 'function') {
      throw new Error('Server module must default-export a serve function')
    }

    await runServeFunction({
      serve: serve as ServeFunction,
      mode: args.mode as ServerMode | undefined,
      host: args.host,
      port: parseCliPortArg(args.port),
      loggerPrefix: args.loggerPrefix,
      workerCount: parseCliMinIntArg('workerCount', args.workerCount, 1),
      shutdownGraceMs: parseCliMinIntArg('shutdownGraceMs', args.shutdownGraceMs, 1),
      restartWindowMs: parseCliMinIntArg('restartWindowMs', args.restartWindowMs, 1),
      maxRestartsPerWindow: parseCliMinIntArg('maxRestartsPerWindow', args.maxRestartsPerWindow, 1),
    })
  },
})
