export type Item = {
  description: null | string
  id: string
  inventoryCode: string
  name: string
}

function isItem (value: unknown): value is Item {
  return typeof value === 'object' && value !== null &&
    'description' in value && (value.description === null || typeof value.description === 'string') &&
    'id' in value && typeof value.id === 'string' &&
    'inventoryCode' in value && typeof value.inventoryCode === 'string' &&
    'name' in value && typeof value.name === 'string'
}

export const maxSearchLength = 256

export type SortColumn = 'description' | 'inventoryCode' | 'name'
export type Sorting = { column: SortColumn, direction: 'asc' | 'desc' }

export function nextSorting (current: Sorting, column: SortColumn): Sorting {
  return { column, direction: current.column === column && current.direction === 'asc' ? 'desc' : 'asc' }
}

export async function getItems (search: string, sorting: Sorting, signal: AbortSignal): Promise<Item[]> {
  const query = new URLSearchParams({ direction: sorting.direction, sort: sorting.column })
  const term = search.trim()
  if (term) query.set('q', term)

  const response = await fetch(`/api/v1/items?${query}`, { signal })
  if (!response.ok) throw new Error(`Inventory API returned ${response.status}`)

  const items: unknown = await response.json()
  if (!Array.isArray(items) || !items.every(item => isItem(item))) {
    throw new Error('Inventory API returned an invalid response')
  }

  return items
}
