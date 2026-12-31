import { join } from 'node:path'
import type { CityOptions } from '../../../examples/city/server/city.ts'
import { type Config, config } from '../../../examples/city/server/config.ts'
import { SUBJECTS } from '../subjects.ts'
import { type RemoteOptions, remoteControl } from './remote.ts'

/** Where the page is, and what this server does differently from the one of the sample city, which it is otherwise. */
export const folder = join(import.meta.dirname, '..')
export const screenConfig: Config = {
  ...config,
  // Both can run at the same time. An embedded database belongs to one of them.
  port: config.anyPort ? 8090 : config.port,
  dataDir: process.env.DATA_DIR || join(folder, 'data/pg'),
}
export const screenOptions: CityOptions = { kinds: SUBJECTS, name: 'openagentui-screen' }

const { REMOTE, REMOTE_URL, REMOTE_HOST, REMOTE_PORT } = process.env
/** The same, and phones can say what a screen should do. */
export const withPhones = (own: Partial<RemoteOptions> = {}): CityOptions => ({
  ...screenOptions,
  ...(REMOTE === 'off'
    ? {}
    : {
        also: remoteControl({
          // Two servers with data of their own have phones of their own as well.
          file: process.env.DATA_DIR ? `${process.env.DATA_DIR}-phones.json` : join(folder, 'data/phones.json'),
          language: config.language,
          ...own,
          ...(REMOTE_URL ? { url: REMOTE_URL } : {}),
          ...(REMOTE_HOST ? { host: REMOTE_HOST } : {}),
          ...(REMOTE_PORT ? { port: Number(REMOTE_PORT) } : {}),
        }),
      }),
})
