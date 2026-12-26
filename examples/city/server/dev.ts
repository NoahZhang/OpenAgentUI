import { join } from 'node:path'
import { config } from './config.ts'
import { serveFresh } from './run.ts'

await serveFresh(join(import.meta.dirname, '..'), config)
