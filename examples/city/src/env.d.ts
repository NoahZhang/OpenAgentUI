/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** "local" runs everything in the browser with sample data; otherwise the Node server does the work. */
  readonly VITE_ENGINE?: string
  /** Address of a map tile service. Without it the ground is plain. */
  readonly VITE_TILES?: string
  /** The credit that service asks for. */
  readonly VITE_TILES_CREDIT?: string
}
