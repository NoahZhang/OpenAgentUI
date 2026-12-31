import { serveBuilt } from '../../../examples/city/server/run.ts'
import { folder, screenConfig, withPhones } from './options.ts'
import { SCREEN_SOURCES } from './sources.ts'

await serveBuilt(folder, SCREEN_SOURCES, screenConfig, withPhones())
