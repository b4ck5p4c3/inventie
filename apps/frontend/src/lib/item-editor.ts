import type { Item } from './items'

export type EditorOption = { id: string, label: string }

export type ItemDetails = {
  categories: EditorOption[]
  categoryIds: string[]
  checkedOutBy: null | string
  checkedOutById: null | string
  createdAt: string
  description: null | string
  id: string
  inventoryNumber: number
  leaseDueDate: null | string
  location: null | string
  name: string
  owner: null | string
  ownerId: null | string
  ownershipPolicy: string
  properties: { label: string, value: unknown }[]
  qty: null | number
  status: Item['status']
  thumbnailUrl: null | string
  type: string
  updatedAt: string
}

export function itemPath (number: number): string {
  return `/${String(number).padStart(6, '0')}`
}

export function formatInventoryNumber (number: number): string {
  const digits = itemPath(number).slice(1)
  return `${digits.slice(0, 3)} ${digits.slice(3)}`
}

export async function getItem (
  number: number,
  { origin = '', signal }: { origin?: string, signal?: AbortSignal } = {}
): Promise<ItemDetails | null> {
  const response = await fetch(`${origin}/api/v1/item?inventoryNumber=${number}`, { cache: 'no-store', signal: signal ?? null })
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Не удалось загрузить карточку.')
  return response.json()
}
