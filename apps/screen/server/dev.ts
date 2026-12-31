import { serveFresh } from '../../../examples/city/server/run.ts'
import { folder, screenConfig, withPhones } from './options.ts'

// While it is being worked on, the page comes with all of its code. That stays on this computer, unless REMOTE_HOST says so.
await serveFresh(folder, screenConfig, withPhones({ fresh: true, host: '127.0.0.1' }))
