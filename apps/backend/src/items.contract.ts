import { oc } from '@orpc/contract'
import { z } from 'zod'

const inventoryNumberSchema = z.number().int().min(0).max(999_999)

const itemStatusSchema = z.enum(['Available', 'InUse', 'Leased', 'Assigned', 'Decommissioned'])

const itemTypeSchema = z.enum(['Serialized', 'NonSerialized'])
const ownershipPolicySchema = z.enum(['FreeUse', 'Shared', 'Private'])
const dateTimeSchema = z.iso.datetime({ offset: true })

export const listItemsInput = z.object({
  direction: z.enum(['asc', 'desc']).default('asc').describe('Sort direction.'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  q: z.string().max(256).describe('Unicode case-insensitive substring in the inventory number, name, or description.').optional(),
  sort: z.enum(['inventoryNumber', 'name', 'description', 'location', 'owner', 'checkedOutBy', 'status', 'createdAt'])
    .default('inventoryNumber').describe('Field to sort by. Missing values are always last.'),
})

const itemSchema = z.object({
  checkedOutBy: z.string().nullable(),
  checkedOutById: z.uuid().nullable(),
  description: z.string().nullable().describe('Explicit description if set, otherwise the imported description or null.'),
  id: z.uuid(),
  inventoryNumber: inventoryNumberSchema,
  location: z.string().nullable(),
  name: z.string(),
  owner: z.string().nullable(),
  ownerId: z.uuid().nullable(),
  status: itemStatusSchema,
})

const itemsSchema = z.object({
  hasNextPage: z.boolean(),
  items: z.array(itemSchema),
  limit: z.number().int(),
  page: z.number().int(),
  totalPages: z.number().int().min(1).describe('Number of pages matching the filter, or 1 if no items match.'),
})

const itemOptionSchema = z.object({ id: z.uuid(), label: z.string() })
const itemOptionsSchema = z.object({
  categories: z.array(itemOptionSchema),
  members: z.array(itemOptionSchema),
})

const itemDetailSchema = itemSchema.extend({
  categories: z.array(itemOptionSchema),
  categoryIds: z.array(z.uuid()),
  createdAt: dateTimeSchema,
  leaseDueDate: dateTimeSchema.nullable(),
  ownershipPolicy: ownershipPolicySchema,
  properties: z.array(z.object({ label: z.string(), value: z.json() })),
  qty: z.number().int().nullable(),
  thumbnailUrl: z.string().nullable(),
  type: itemTypeSchema,
  updatedAt: dateTimeSchema,
})

export type ItemDetail = z.infer<typeof itemDetailSchema>
export type ItemOptions = z.infer<typeof itemOptionsSchema>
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
  ownershipPolicy: ownershipPolicySchema.optional(),
  ownerUsername: z.string().trim().min(1).max(256).optional(),
  source: z.enum(['csv', 'labeler']).optional(),
  status: itemStatusSchema.optional(),
  type: itemTypeSchema.optional(),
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

const updateItemInput = z.strictObject({
  ...itemFields,
  categoryIds: z.array(z.uuid()).optional().describe('Replace all categories; an empty array clears them.'),
  description: z.string().nullable().optional().describe('Override the imported description. Null hides the imported description.'),
  leaseDueDate: dateTimeSchema.nullable().optional(),
  location: itemFields.location.unwrap().nullable().optional(),
  nextInventoryNumber: inventoryNumberSchema.optional(),
  qty: z.number().int().min(0).max(2_147_483_647).nullable().optional(),
  rawMetadata: z.json().optional().describe('Replace raw metadata before applying any supplied source metadata or description.'),
  thumbnailUrl: z.string().nullable().optional(),
})
  .refine(hasValidReferences, 'Specify one owner identifier and provide source and metadata together')
  .refine(({ categoryIds, categoryLabel }) => categoryIds === undefined || categoryLabel === undefined,
    'Specify either categoryIds or categoryLabel, not both')
  .refine(({ inventoryNumber: _, ...fields }) => Object.values(fields).some(value => value !== undefined),
    'Provide at least one field to update')

const itemNumberQuery = z.strictObject({ inventoryNumber: z.union([z.number(), z.string().regex(/^[0-9]{1,6}$/).transform(Number)]).pipe(inventoryNumberSchema) })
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
    .input(z.object({ query: itemNumberQuery }))
    .output(deleteItemOutput),
  getItem: oc.route({
    description: 'Read one item, its selected members and categories, and its display properties by inventory number.',
    inputStructure: 'detailed',
    method: 'GET',
    path: '/api/v1/item',
    summary: 'Get an inventory item',
    tags: ['Inventory'],
  }).errors({
    BAD_REQUEST: { message: 'Invalid query parameters' },
    INTERNAL_SERVER_ERROR: { message: 'Could not read inventory item' },
    NOT_FOUND: notFound,
  }).input(z.object({ query: itemNumberQuery })).output(itemDetailSchema),
  getItemOptions: oc.route({
    method: 'GET',
    path: '/api/v1/item-options',
    summary: 'List member and category options for inventory items',
    tags: ['Inventory'],
  }).errors({ INTERNAL_SERVER_ERROR: { message: 'Could not list inventory item options' } }).output(itemOptionsSchema),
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
