import { type CatalogInput, mergeCatalogs } from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'

/** What the model may use: the standard components, one of our own, our data, and one thing it can ask for. */
export const catalog: CatalogInput = mergeCatalogs(standardCatalog, {
  components: {
    Stars: { desc: 'Shows a rating from 0 to 5 as stars.', props: 'value: number', children: 'none' },
  },
  sources: {
    Books: {
      label: 'Books',
      desc: 'Books in the shop and how many were sold this year, one row for each book',
      fields: {
        title: { type: 'string', label: 'Title' },
        kind: { type: 'string', label: 'Kind', values: ['novel', 'history', 'science'] },
        sold: { type: 'number', label: 'Sold' },
        rating: { type: 'number', label: 'Rating' },
      },
      params: "kind?: 'novel' | 'history' | 'science'",
    },
  },
  actions: {
    order: { desc: 'Orders more copies of a book', params: 'title: string; copies: number' },
  },
})
