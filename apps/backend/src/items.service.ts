import type { OnApplicationShutdown } from '@nestjs/common'

import type { Item, ItemPage, ListItemsInput } from './items.contract.js'

type Database = typeof import('@bksp/inventie-db').prisma
type Sql = typeof import('@bksp/inventie-db').Prisma.sql

export interface ItemReader {
  disconnect?: () => Promise<void>
  readItems: (input: ListItemsInput) => Promise<Item[]>
}

export function createItemReader (database: Database, sql: Sql): ItemReader {
  return {
    disconnect: async () => database.$disconnect(),
    readItems: async ({ direction, limit, page, q, sort }) => {
      const columns = {
        createdAt: sql`"createdAt"`,
        description: sql`description`,
        inventoryNumber: sql`"inventoryNumber"`,
        name: sql`name`,
      }
      const order = direction === 'asc' ? sql`ASC` : sql`DESC`
      const needle = q?.trim() ?? ''
      const filter = needle
        ? sql`
          WHERE
                  strpos(lower(normalize(name)), lower(normalize(${needle}::text))) > 0 OR
                  strpos(lower(normalize(description)), lower(normalize(${needle}::text))) > 0 OR
                  strpos("inventoryNumber"::text, ${needle}) > 0
        `
        : sql``

      return database.$queryRaw<Item[]>(sql`
        SELECT id, name, "inventoryNumber", "ownerId", "checkedOutById", description
        FROM (
          SELECT id, name, "inventoryNumber", "ownerId", "checkedOutById", "createdAt", CASE
            WHEN jsonb_typeof("rawMetadata" #> '{labeler,description}') = 'string'
              THEN "rawMetadata" #>> '{labeler,description}'
            WHEN jsonb_typeof("rawMetadata" -> 'description') = 'string'
              THEN "rawMetadata" ->> 'description'
          END AS description
          FROM "Item"
        ) AS items
        ${filter}
        ORDER BY ${columns[sort]} ${order} NULLS LAST, "inventoryNumber" ${order}
        LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}
      `)
    },
  }
}

export class ItemsService implements OnApplicationShutdown {
  constructor (private readonly reader: ItemReader) {}

  async list (input: ListItemsInput): Promise<ItemPage> {
    const { limit, page } = input
    const items = await this.reader.readItems(input)
    return { hasNextPage: items.length > limit, items: items.slice(0, limit), limit, page }
  }

  async onApplicationShutdown (): Promise<void> {
    await this.reader.disconnect?.()
  }
}
