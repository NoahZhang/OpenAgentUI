import { type CatalogInput, type Json, mergeCatalogs } from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'

export interface Sample {
  name: string
  source: string
  /** Full of numbers without a source, which are marked as such. */
  invented?: true
}

/** One language of the playground: what there is to read, and what to begin with. */
export interface Samples {
  catalog: CatalogInput
  query(source: string, params: Json): Promise<unknown>
  samples: Sample[]
}

export const withStandard = (own: CatalogInput): CatalogInput =>
  mergeCatalogs(standardCatalog, { ...own, frames: true })
