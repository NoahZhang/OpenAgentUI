import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDocument, defineCatalog } from '@openagentui/core'
import { timeByWork } from '../../../packages/core/test/clock.ts'
import { SAMPLES } from '../src/samples/index.ts'

timeByWork()

for (const [language, { catalog, query, samples }] of Object.entries(SAMPLES))
  for (const { name, source, invented } of samples)
    test(`the sample "${name}" has nothing wrong with it (${language})`, async () => {
      const { problems, store } = await checkDocument(source, { catalog: defineCatalog(catalog), read: query })
      // The overview of components is full of invented numbers, and they are marked as such.
      assert.deepEqual(invented ? problems.filter((p) => !p.endsWith('has no source')) : problems, [])
      assert.ok(store.text().length > 10)
    })
