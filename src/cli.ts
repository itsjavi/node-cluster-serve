#!/usr/bin/env node

import { runMain } from 'citty'
import { nodeClusterServeCommand } from './lib/cli.ts'

await runMain(nodeClusterServeCommand)
