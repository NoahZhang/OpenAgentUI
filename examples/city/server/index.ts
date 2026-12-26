import { join } from 'node:path'
import { CITY_SOURCES } from './built.ts'
import { config } from './config.ts'
import { serveBuilt } from './run.ts'

await serveBuilt(join(import.meta.dirname, '..'), CITY_SOURCES, config)
