export type Item = {
  description: null | string
  id: string
  inventoryNumber: number
  name: string
}

export type ItemPage = {
  hasNextPage: boolean
  items: Item[]
  limit: number
  page: number
}

function isItem (value: unknown): value is Item {
  return typeof value === 'object' && value !== null &&
    'description' in value && (value.description === null || typeof value.description === 'string') &&
    'id' in value && typeof value.id === 'string' &&
    'inventoryNumber' in value && typeof value.inventoryNumber === 'number' && Number.isSafeInteger(value.inventoryNumber) &&
    'name' in value && typeof value.name === 'string'
}

function isPositiveInteger (value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function isItemPage (value: unknown): value is ItemPage {
  return typeof value === 'object' && value !== null &&
    'hasNextPage' in value && typeof value.hasNextPage === 'boolean' &&
    'items' in value && Array.isArray(value.items) && value.items.every(item => isItem(item)) &&
    'limit' in value && isPositiveInteger(value.limit) &&
    'page' in value && isPositiveInteger(value.page)
}

export const maxSearchLength = 256
const pageLimit = 50

export type SortColumn = 'createdAt' | 'description' | 'inventoryNumber' | 'name'
export type Sorting = { column: SortColumn, direction: 'asc' | 'desc' }

export function nextSorting (current: Sorting, column: SortColumn): Sorting {
  return { column, direction: current.column === column && current.direction === 'asc' ? 'desc' : 'asc' }
}

export async function getItems (
  search: string,
  sorting: Sorting,
  page: number,
  signal: AbortSignal
): Promise<ItemPage> {
  const query = new URLSearchParams({
    direction: sorting.direction,
    limit: String(pageLimit),
    page: String(page),
    sort: sorting.column,
  })
  const term = search.trim()
  if (term) query.set('q', term)

  const response = await fetch(`/api/v1/items?${query}`, { signal })
  if (!response.ok) throw new Error(`Inventory API returned ${response.status}`)

  const result: unknown = await response.json()
  if (!isItemPage(result)) {
    throw new Error('Inventory API returned an invalid response')
  }

  return result
}
