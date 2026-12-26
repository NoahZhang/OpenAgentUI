import { join } from 'node:path'
import type { CityOptions } from '../../../examples/city/server/city.ts'
import { type Config, config } from '../../../examples/city/server/config.ts'
import { SUBJECTS } from '../subjects.ts'

/** Where the page is, and what this server does differently from the one of the sample city, which it is otherwise. */
export const folder = join(import.meta.dirname, '..')
export const screenConfig: Config = {
  ...config,
  // Both can run at the same time. An embedded database belongs to one of them.
  port: config.anyPort ? 8090 : config.port,
  dataDir: process.env.DATA_DIR || join(folder, 'data/pg'),
}
export const screenOptions: CityOptions = { kinds: SUBJECTS, name: 'openagentui-screen' }
