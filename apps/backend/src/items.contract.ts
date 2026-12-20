import { oc } from '@orpc/contract'
import { z } from 'zod'

export const listItemsInput = z.object({
  direction: z.enum(['asc', 'desc']).default('asc').describe('Sort direction.'),
  q: z.string().max(256).describe('Unicode case-insensitive substring in the inventory code, name, or description.').optional(),
  sort: z.enum(['inventoryCode', 'name', 'description']).default('inventoryCode').describe('Field to sort by. Missing descriptions are always last.'),
})

const itemSchema = z.object({
  description: z.string().nullable().describe('Imported description, or null if unavailable.'),
  id: z.uuid(),
  inventoryCode: z.string(),
  name: z.string(),
})

const itemsSchema = z.array(itemSchema).meta({
  examples: [[{
    description: 'Handheld meter with test leads',
    id: '285aa381-e202-47a7-819d-f670cb36b000',
    inventoryCode: 'BKSP-000263',
    name: 'Digital multimeter',
  }], []],
})

export type Item = z.infer<typeof itemSchema>
export type ListItemsInput = z.infer<typeof listItemsInput>

export const inventoryContract = {
  listItems: oc.route({
    description: 'Search and sort the inventory. An empty inventory or a search with no matches returns `[]`.',
    method: 'GET',
    path: '/api/v1/items',
    successDescription: 'The matching inventory items.',
    summary: 'List inventory items',
    tags: ['Inventory'],
  })
    .errors({
      BAD_REQUEST: { message: 'Invalid query parameters' },
      INTERNAL_SERVER_ERROR: { message: 'Could not list inventory items' },
    })
    .input(listItemsInput)
    .output(itemsSchema),
}
