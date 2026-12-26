/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** "local" runs everything in the browser with sample data; otherwise the Node server does the work. */
  readonly VITE_ENGINE?: string
}
