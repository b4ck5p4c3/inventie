import { oc } from '@orpc/contract'
import { z } from 'zod'

const inventoryNumberSchema = z.number().int().min(0).max(999_999)

export const listItemsInput = z.object({
  direction: z.enum(['asc', 'desc']).default('asc').describe('Sort direction.'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  q: z.string().max(256).describe('Unicode case-insensitive substring in the inventory number, name, or description.').optional(),
  sort: z.enum(['inventoryNumber', 'name', 'description', 'createdAt']).default('inventoryNumber').describe('Field to sort by. Missing descriptions are always last.'),
})

const itemSchema = z.object({
  checkedOutById: z.uuid().nullable(),
  description: z.string().nullable().describe('Imported description, or null if unavailable.'),
  id: z.uuid(),
  inventoryNumber: inventoryNumberSchema,
  name: z.string(),
  ownerId: z.uuid().nullable(),
})

const itemsSchema = z.object({
  hasNextPage: z.boolean(),
  items: z.array(itemSchema),
  limit: z.number().int(),
  page: z.number().int(),
})

export type ItemPage = z.infer<typeof itemsSchema>
export type Item = z.infer<typeof itemSchema>
export type ListItemsInput = z.infer<typeof listItemsInput>

const itemFields = {
  categoryLabel: z.string().trim().min(1).max(512).optional(),
  checkedOutById: z.uuid().nullish(),
  inventoryNumber: inventoryNumberSchema,
  location: z.string().trim().min(1).max(512).optional(),
  metadata: z.record(z.string(), z.json()).optional(),
  name: z.string().trim().min(1).max(512).optional(),
  ownerId: z.uuid().nullish(),
  ownershipPolicy: z.enum(['FreeUse', 'Shared', 'Private']).optional(),
  ownerUsername: z.string().trim().min(1).max(256).optional(),
  source: z.enum(['csv', 'labeler']).optional(),
  status: z.enum(['Available', 'InUse', 'Leased', 'Assigned', 'Decommissioned']).optional(),
  type: z.enum(['Serialized', 'NonSerialized']).optional(),
}

function hasValidReferences (input: {
  metadata?: object
  ownerId?: null | string
  ownerUsername?: string
  source?: string
}) {
  return !(input.ownerId !== undefined && input.ownerUsername) && Boolean(input.source) === Boolean(input.metadata)
}

const createItemInput = z.strictObject({
  ...itemFields,
  inventoryNumber: inventoryNumberSchema.optional(),
  name: itemFields.name.unwrap(),
})
  .refine(hasValidReferences, 'Specify one owner identifier and provide source and metadata together')

const updateItemInput = z.strictObject(itemFields)
  .refine(hasValidReferences, 'Specify one owner identifier and provide source and metadata together')
  .refine(({ inventoryNumber: _, ...fields }) => Object.values(fields).some(value => value !== undefined),
    'Provide at least one field to update')

const deleteItemQuery = z.strictObject({ inventoryNumber: z.union([z.number(), z.string().regex(/^[0-9]{1,6}$/).transform(Number)]).pipe(inventoryNumberSchema) })
const itemResult = z.object({ id: z.uuid(), warning: z.string().optional() })
const createItemOutput = itemResult.extend({ action: z.literal('created'), inventoryNumber: inventoryNumberSchema })
const updateItemOutput = itemResult.extend({ action: z.enum(['updated', 'unchanged']) })
const deleteItemOutput = z.object({ id: z.uuid() })

export type CreateItemInput = z.infer<typeof createItemInput>
export type UpdateItemInput = z.infer<typeof updateItemInput>
export type CreateItemOutput = z.infer<typeof createItemOutput>
export type UpdateItemOutput = z.infer<typeof updateItemOutput>

const mutationErrors = {
  BAD_REQUEST: { message: 'Invalid item payload' },
  CONFLICT: { message: 'Conflicting item record' },
  INTERNAL_SERVER_ERROR: { message: 'Could not save inventory item' },
  SERVICE_UNAVAILABLE: { message: 'Inventory writes are disabled' },
  UNPROCESSABLE_CONTENT: { message: 'Item cannot be saved' },
}
const notFound = { message: 'Inventory item not found' }

export const inventoryContract = {
  createItem: oc.route({
    description: 'Create an item with the supplied number or the next number after the current maximum. An occupied number returns 409.',
    method: 'POST',
    path: '/api/v1/item',
    successStatus: 201,
    summary: 'Create an inventory item',
    tags: ['Inventory'],
  }).errors(mutationErrors).input(createItemInput).output(createItemOutput),
  deleteItem: oc.route({
    description: 'Delete one item by inventory number. Records referenced by inventory history or attributes are protected.',
    inputStructure: 'detailed',
    method: 'DELETE',
    path: '/api/v1/item',
    summary: 'Delete an inventory item',
    tags: ['Inventory'],
  }).errors({ ...mutationErrors, NOT_FOUND: notFound })
    .input(z.object({ query: deleteItemQuery }))
    .output(deleteItemOutput),
  listItems: oc.route({
    description: 'Search and sort the inventory. Results are filtered and sorted before pagination.',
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
  updateItem: oc.route({
    description: 'Update supplied fields on an existing item identified by inventory number.',
    method: 'PATCH',
    path: '/api/v1/item',
    summary: 'Update an inventory item',
    tags: ['Inventory'],
  }).errors({ ...mutationErrors, NOT_FOUND: notFound }).input(updateItemInput).output(updateItemOutput),
}
