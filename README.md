# node-cluster-serve

Wrap a Node.js `serve` function with resolved runtime context (`host`, `port`, `mode`, etc.),
optional `node:cluster` workers, graceful shutdown, and worker restart limits.

- **Library:** `runServeFunction` resolves runtime context and calls the passed `serve` function.
- **CLI:** `node-cluster-serve` resolves a module path, `import()`s it, and passes `default` as
  `serve`.

## Install

```bash
npm install node-cluster-serve
# or
npx nypm add node-cluster-serve
```

## Quick Start (CLI)

Your server module must **default-export** an async `serve` function. Return something with `close`
(typically an `http.Server`) so SIGTERM/SIGINT can shut down gracefully.

`serve` receives a **`ServeContext`**: `Omit<ServeOptions, 'serve'>`. The runner sets defaults for
`mode`, `port`, `loggerPrefix`, `workerCount`, and shutdown/restart fields. **`host` may be
`undefined`** if nothing was passed and no local IPv4 was discovered (use a fallback when calling
`listen`, as below).

```ts
// e.g. ./server.js (or ./server.ts if your Node/runtime can import TypeScript)
import { createServer } from 'node:http'
import type { ServeContext } from 'node-cluster-serve'

export default async function serve({ host, port }: ServeContext) {
  const httpServer = createServer((_req, res) => {
    res.end('ok\n')
  })

  await new Promise<void>((resolve, reject) => {
    httpServer.listen({ port, host: host ?? '0.0.0.0' }, (err) => (err ? reject(err) : resolve()))
  })

  return httpServer
}
```

Run it (use a path Node can `import()` — usually compiled **`.js`**, unless you rely on TypeScript
stripping or a loader):

```bash
node-cluster-serve ./dist/server.js --mode production --port 3000 --workerCount 4
```

## CLI Arguments

```text
node-cluster-serve <serverModuleFile> [options]
```

- `serverModuleFile` (positional, required): file path or `file:` URL to the server module.
- `--mode`: `development | production | test` (default: `NODE_ENV`)
- `--host`: bind host (default: `HOST` env, else first local IPv4)
- `--port`: bind port (default: `PORT` env, else `3000`)
- `--loggerPrefix`: log prefix (default: `[node-cluster-serve]`)
- `--workerCount`: worker count (default: `WORKER_COUNT` or `WEB_CONCURRENCY` env, else `1`)
- `--shutdownGraceMs`: graceful shutdown timeout in ms (default: `10000`)
- `--restartWindowMs`: crash restart accounting window in ms (default: `30000`)
- `--maxRestartsPerWindow`: restart cap per window (default: `10`)

The CLI resolves `serverModuleFile` to a `file:` URL and `import()`s it; **`default`** must be the
`serve` function. Non-`file:` URLs (e.g. `https:`) are rejected.

## Programmatic usage

Import `serve` yourself and pass it on `options.serve`.

```ts
import { runServeFunction } from 'node-cluster-serve'
import serve from './server.js'

await runServeFunction({
  serve,
  mode: 'production',
  host: '0.0.0.0',
  port: 3000,
  workerCount: 4,
  loggerPrefix: '[my-app]',
  shutdownGraceMs: 10_000,
  restartWindowMs: 30_000,
  maxRestartsPerWindow: 10,
})
```

**When the promise resolves:** it does **not** mean the process is about to exit — the HTTP server
(or whatever you started) keeps the event loop alive.

- **Single worker (`workerCount === 1`):** resolves after `serve` has resolved (e.g. after `listen`)
  and signal handlers are registered.
- **Cluster primary (`workerCount > 1`):** resolves after workers are forked and the primary’s
  handlers are registered; each worker runs `serve` on its own.

**Return value:** `runServeFunction` fulfills with the **`ServeContext`** object passed into `serve`
(same reference).

**Cluster mode:** forked workers start a **new Node process** and re-run your **entry file**. That
entry should call `runServeFunction` again with the same `serve` (usually by importing a shared
module) so each process has a real function reference.

## Embedding the CLI

`nodeClusterServeCommand` is exported from `node-cluster-serve` for use with
[citty](https://github.com/unjs/citty).

## Serve function contract

```ts
type ServeFunction = (context: ServeContext) => Promise<ClosableServer | void>
type ServeContext = Omit<ServeOptions, 'serve'>
```

`ClosableServer` may be:

- `{ close(callback) }`, or
- `{ close(): void | Promise<void> }`, or
- omitted (`void`) if you handle shutdown yourself.

The CLI expects a **`ServeModule`**: `{ default: ServeFunction }`.

On SIGTERM/SIGINT, each **worker** awaits `close()` on the value returned from `serve`, then exits.
The **primary** signals workers to shut down when using cluster mode.

## Environment variables

- `NODE_ENV`: fallback for `mode`
- `HOST`: fallback for `host`
- `PORT`: fallback for `port`
- `WORKER_COUNT` / `WEB_CONCURRENCY`: fallback for `workerCount` when not set on the CLI or in
  options; if both are set, **`WORKER_COUNT` wins**

## License

MIT
