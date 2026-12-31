/** Everything the page of the screen is made from, see builtFrom() in examples/city/server/built.ts. */
export const SCREEN_SOURCES = [
  'package-lock.json',
  'packages/core/src',
  'packages/react/src',
  'examples/city/shared',
  'examples/city/src/common',
  ...['index.html', 'remote.html', 'subjects.ts', 'shared', 'flights', 'city', 'src', 'vite.config.ts'].map(
    (name) => `apps/screen/${name}`,
  ),
]
