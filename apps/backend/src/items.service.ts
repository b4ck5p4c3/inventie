import type { Prisma } from '@bksp/inventie-db'
import type { OnApplicationShutdown } from '@nestjs/common'

import type { Item, ItemDetail, ItemOptions, ItemPage, ListItemsInput } from './items.contract.js'

import { attributePropertySelect, resolveProperties } from './item-properties.js'

type Database = typeof import('@bksp/inventie-db').prisma
type Sql = typeof import('@bksp/inventie-db').Prisma.sql

export interface ItemReader {
  disconnect?: () => Promise<void>
  readItem: (inventoryNumber: number) => Promise<ItemDetail | null>
  readItemOptions: () => Promise<ItemOptions>
  readItems: (input: ListItemsInput) => Promise<{ items: Item[], totalItems: number }>
}

export function createItemReader (database: Database, sql: Sql): ItemReader {
  return {
    disconnect: async () => database.$disconnect(),
    readItem: async inventoryNumber => {
      const item = await database.item.findUnique({
        select: {
          AttributeValues: { orderBy: { attributeId: 'asc' }, select: attributePropertySelect },
          Categories: { orderBy: { id: 'asc' }, select: { id: true, name: true } },
          CheckedOutBy: { select: { username: true } },
          checkedOutById: true,
          createdAt: true,
          id: true,
          inventoryNumber: true,
          leaseDueDate: true,
          location: true,
          name: true,
          Owner: { select: { username: true } },
          ownerId: true,
          ownershipPolicy: true,
          qty: true,
          rawMetadata: true,
          status: true,
          thumbnailUrl: true,
          type: true,
          updatedAt: true,
        },
        where: { inventoryNumber },
      })
      if (!item) return null

      const {
        AttributeValues, Categories, CheckedOutBy, createdAt, leaseDueDate, Owner, rawMetadata, updatedAt, ...scalars
      } = item
      return {
        ...scalars,
        categories: Categories.map(({ id, name }) => ({ id, label: name })),
        categoryIds: Categories.map(({ id }) => id),
        checkedOutBy: CheckedOutBy?.username ?? null,
        createdAt: createdAt.toISOString(),
        description: resolveDescription(rawMetadata),
        leaseDueDate: leaseDueDate?.toISOString() ?? null,
        owner: Owner?.username ?? null,
        properties: resolveProperties(rawMetadata, AttributeValues, Categories.length > 0),
        updatedAt: updatedAt.toISOString(),
      }
    },
    readItemOptions: async () => {
      const [members, categories] = await Promise.all([
        database.member.findMany({ orderBy: [{ username: 'asc' }, { id: 'asc' }], select: { id: true, username: true } }),
        database.category.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
      ])
      return {
        categories: categories.map(({ id, name }) => ({ id, label: name })),
        members: members.map(({ id, username }) => ({ id, label: username })),
      }
    },
    readItems: async ({ direction, limit, page, q, sort }) => {
      const columns = {
        checkedOutBy: sql`"checkedOutBy"`,
        createdAt: sql`"createdAt"`,
        description: sql`description`,
        inventoryNumber: sql`"inventoryNumber"`,
        location: sql`location`,
        name: sql`name`,
        owner: sql`owner`,
        status: sql`status`,
      }
      const order = direction === 'asc' ? sql`ASC` : sql`DESC`
      const needle = q?.trim() ?? ''
      const number = /^[0-9 ]+$/.test(needle) ? needle.replaceAll(' ', '') : ''
      const numberFilter = number ? sql`OR strpos(lpad("inventoryNumber"::text, 6, '0'), ${number}) > 0` : sql``
      const filter = needle
        ? sql`
          WHERE
                  strpos(lower(normalize(name)), lower(normalize(${needle}::text))) > 0 OR
                  strpos(lower(normalize(description)), lower(normalize(${needle}::text))) > 0
                  ${numberFilter}
        `
        : sql``

      const filteredItems = sql`
        FROM (
          SELECT item.id, item.name, item."inventoryNumber", item.location, item.status, item."createdAt",
            item."ownerId", owner.username AS owner, item."checkedOutById", checkout.username AS "checkedOutBy", CASE
            WHEN jsonb_typeof("rawMetadata" -> 'descriptionOverride') IN ('string', 'null')
              THEN "rawMetadata" ->> 'descriptionOverride'
            WHEN jsonb_typeof("rawMetadata" #> '{labeler,description}') = 'string'
              THEN "rawMetadata" #>> '{labeler,description}'
            WHEN jsonb_typeof("rawMetadata" -> 'description') = 'string'
              THEN "rawMetadata" ->> 'description'
          END AS description
          FROM "Item" AS item
          LEFT JOIN "Member" AS owner ON owner.id = item."ownerId"
          LEFT JOIN "Member" AS checkout ON checkout.id = item."checkedOutById"
        ) AS items
        ${filter}
      `

      const [items, [count]] = await database.$transaction([
        database.$queryRaw<Item[]>(sql`
          SELECT id, name, "inventoryNumber", location, status, "ownerId", owner, "checkedOutById", "checkedOutBy", description
          ${filteredItems}
          ORDER BY ${columns[sort]} ${order} NULLS LAST, "inventoryNumber" ${order}
          LIMIT ${limit} OFFSET ${(page - 1) * limit}
        `),
        database.$queryRaw<[{ total: bigint }]>(sql`SELECT count(*) AS total ${filteredItems}`),
      ], { isolationLevel: 'RepeatableRead' })
      return { items, totalItems: Number(count.total) }
    },
  }
}

// Keep this precedence in sync with the list query, which resolves descriptions before filtering and sorting.
function resolveDescription (rawMetadata: Prisma.JsonValue): null | string {
  if (!rawMetadata || typeof rawMetadata !== 'object' || Array.isArray(rawMetadata)) return null
  const { description, descriptionOverride, labeler } = rawMetadata
  if (descriptionOverride === null || typeof descriptionOverride === 'string') return descriptionOverride
  if (labeler && typeof labeler === 'object' && !Array.isArray(labeler) && typeof labeler.description === 'string') {
    return labeler.description
  }
  return typeof description === 'string' ? description : null
}

export class ItemsService implements OnApplicationShutdown {
  constructor (private readonly reader: ItemReader) {}

  async get (inventoryNumber: number): Promise<ItemDetail | null> {
    return this.reader.readItem(inventoryNumber)
  }

  async getOptions (): Promise<ItemOptions> {
    return this.reader.readItemOptions()
  }

  async list (input: ListItemsInput): Promise<ItemPage> {
    const { limit, page } = input
    const { items, totalItems } = await this.reader.readItems(input)
    const totalPages = Math.max(1, Math.ceil(totalItems / limit))
    return { hasNextPage: page < totalPages, items, limit, page, totalPages }
  }

  async onApplicationShutdown (): Promise<void> {
    await this.reader.disconnect?.()
  }
}
