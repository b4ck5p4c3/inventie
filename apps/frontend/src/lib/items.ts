const itemStatuses = ['Available', 'InUse', 'Leased', 'Assigned', 'Decommissioned'] as const
type ItemStatus = typeof itemStatuses[number]

export const statusLabels = {
  Assigned: 'Выдано',
  Available: 'Доступно',
  Decommissioned: 'Списано',
  InUse: 'В работе',
  Leased: 'Во временной выдаче',
} satisfies Record<ItemStatus, string>

export type Item = {
  checkedOutBy: null | string
  description: null | string
  id: string
  inventoryNumber: number
  location: null | string
  name: string
  owner: null | string
  status: ItemStatus
}

export type ItemPage = {
  hasNextPage: boolean
  items: Item[]
  limit: number
  page: number
  totalPages: number
}

function isNullableString (value: unknown): value is null | string {
  return value === null || typeof value === 'string'
}

function isItem (value: unknown): value is Item {
  return typeof value === 'object' && value !== null &&
    'checkedOutBy' in value && isNullableString(value.checkedOutBy) &&
    'description' in value && isNullableString(value.description) &&
    'id' in value && typeof value.id === 'string' &&
    'inventoryNumber' in value && typeof value.inventoryNumber === 'number' && Number.isSafeInteger(value.inventoryNumber) &&
    'location' in value && isNullableString(value.location) &&
    'name' in value && typeof value.name === 'string' &&
    'owner' in value && isNullableString(value.owner) &&
    'status' in value && (itemStatuses as readonly unknown[]).includes(value.status)
}

function isPositiveInteger (value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function isItemPage (value: unknown): value is ItemPage {
  return typeof value === 'object' && value !== null &&
    'hasNextPage' in value && typeof value.hasNextPage === 'boolean' &&
    'items' in value && Array.isArray(value.items) && value.items.every(item => isItem(item)) &&
    'limit' in value && isPositiveInteger(value.limit) &&
    'page' in value && isPositiveInteger(value.page) &&
    'totalPages' in value && isPositiveInteger(value.totalPages)
}

export const maxSearchLength = 256
const pageLimit = 50

export type SortColumn = 'createdAt' | keyof Omit<Item, 'id'>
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
