import type { FieldSpec, SourceSpec } from '@openagentui/core'

/** What an ontology platform tells us about itself: object types, their properties, how they relate. */
export interface OntologyType {
  name: string
  label: string
  desc: string
  properties: Record<string, FieldSpec<string>>
}

export interface Ontology {
  name: string
  /** What its labels are written in. */
  language?: string
  types: OntologyType[]
}

export interface ObjectQuery {
  where?: Record<string, unknown>
  sort?: string
  limit?: number
}

const TS: Record<FieldSpec['type'], string> = {
  string: 'string',
  number: 'number',
  boolean: 'boolean',
  'string[]': 'string',
  'number[]': 'number',
}

/**
 * Object types become data sources of the interface library. This is the only place where
 * the two meet: the library does not know what an ontology is.
 */
export function toSources(ontology: Ontology): Record<string, SourceSpec<string>> {
  return Object.fromEntries(
    ontology.types.map((t) => {
      // Only what makes sense to compare for equality. Numbers are compared after reading.
      const where = Object.entries(t.properties)
        .filter(([, f]) => !f.type.startsWith('number'))
        .map(([name, f]) => `${name}?: ${TS[f.type]} | ${TS[f.type]}[]`)
        .join('; ')
      return [
        t.name,
        {
          desc: t.desc,
          label: t.label,
          fields: t.properties,
          params: `where?: { ${where} }; sort?: string; limit?: number`,
        },
      ]
    }),
  )
}
