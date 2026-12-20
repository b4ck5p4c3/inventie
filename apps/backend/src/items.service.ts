import type { OnApplicationShutdown } from '@nestjs/common'

import { caseFold } from 'unicode-case-folding'

import type { Item, ListItemsInput } from './items.contract.js'

type ItemRow = { rawMetadata: unknown } & Omit<Item, 'description'>

export interface ItemReader {
  disconnect?: () => Promise<void>
  readItems: () => Promise<ItemRow[]>
}

const collator = new Intl.Collator('en', { sensitivity: 'base' })

function getDescription (metadata: unknown): null | string {
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) return null

  if ('labeler' in metadata) {
    const { labeler } = metadata
    if (typeof labeler === 'object' && labeler !== null && 'description' in labeler && typeof labeler.description === 'string') {
      return labeler.description
    }
  }

  return 'description' in metadata && typeof metadata.description === 'string' ? metadata.description : null
}

function fold (value: string): string {
  return caseFold(value.normalize('NFC')).normalize('NFC')
}

export class ItemsService implements OnApplicationShutdown {
  private pendingRead?: Promise<readonly Item[]>
  private snapshot?: { expiresAt: number, items: readonly Item[] }

  constructor (private readonly reader: ItemReader) {}

  private async readItems (): Promise<readonly Item[]> {
    if (this.snapshot && Date.now() < this.snapshot.expiresAt) return this.snapshot.items

    this.pendingRead ??= this.reader.readItems().then(rows => {
      const items = rows.map(({ id, inventoryCode, name, rawMetadata }) => ({
        description: getDescription(rawMetadata),
        id,
        inventoryCode,
        name,
      }))

      this.snapshot = { expiresAt: Date.now() + 1000, items }
      return items
    }).finally(() => {
      this.pendingRead = undefined
    })

    return this.pendingRead
  }

  async list (input: ListItemsInput): Promise<Item[]> {
    const needle = fold(input.q?.trim() ?? '')
    const items = await this.readItems()

    const matchingItems = needle
      ? items.filter(({ description, inventoryCode, name }) =>
          [inventoryCode, name, description].some(value => value !== null && fold(value).includes(needle))
        )
      : [...items]

    return matchingItems.sort((left, right) => {
      const leftValue = left[input.sort]
      const rightValue = right[input.sort]

      if (leftValue === null && rightValue !== null) return 1
      if (rightValue === null && leftValue !== null) return -1

      const order = leftValue === null || rightValue === null ? 0 : collator.compare(leftValue, rightValue)
      return (input.direction === 'desc' ? -order : order) || left.id.localeCompare(right.id, 'en')
    })
  }

  async onApplicationShutdown (): Promise<void> {
    await this.reader.disconnect?.()
  }
}
