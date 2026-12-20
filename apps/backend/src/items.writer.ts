import { Prisma } from '@bksp/inventie-db'
import { isDeepStrictEqual } from 'node:util'

import type { CreateItemInput, CreateItemOutput, UpdateItemInput, UpdateItemOutput } from './items.contract.js'

type Database = typeof import('@bksp/inventie-db').prisma

export class ItemWriteError extends Error {
  constructor (readonly code: 'CONFLICT' | 'NOT_FOUND' | 'UNPROCESSABLE_CONTENT', message: string) {
    super(message)
  }
}

async function resolveOwner (
  transaction: Prisma.TransactionClient,
  { ownerId, ownerUsername }: Pick<CreateItemInput, 'ownerId' | 'ownerUsername'>
) {
  if (ownerId === null) return null
  if (!ownerId && !ownerUsername) return

  const owners = await transaction.member.findMany({
    select: { id: true },
    take: 2,
    where: ownerId ? { id: ownerId } : { username: ownerUsername },
  })
  if (owners.length !== 1) throw new ItemWriteError('UNPROCESSABLE_CONTENT', 'Owner must identify one existing member')
  return owners[0].id
}

async function resolveCategory (transaction: Prisma.TransactionClient, label?: string) {
  if (!label) return {}

  const categories = await transaction.category.findMany({ select: { id: true, name: true, parentId: true } })
  const byId = new Map(categories.map(category => [category.id, category]))
  const candidates = categories.filter(category => {
    if (category.name === label) return true
    const names = [category.name]
    const visited = new Set([category.id])
    let parentId = category.parentId
    while (parentId) {
      const parent = byId.get(parentId)
      if (!parent || visited.has(parentId)) return false
      visited.add(parentId)
      names.unshift(parent.name)
      parentId = parent.parentId
    }
    return names.join(' / ') === label
  })
  return candidates.length === 1
    ? { categoryId: candidates[0].id }
    : { warning: 'Category missing or ambiguous; no category was linked' }
}

function mergeMetadata (saved: Prisma.JsonValue, { metadata, source }: UpdateItemInput) {
  if (!source || !metadata) return
  if (saved !== null && (typeof saved !== 'object' || Array.isArray(saved))) {
    throw new ItemWriteError('CONFLICT', 'Existing item metadata cannot be merged')
  }

  const merged = { ...saved, [source]: metadata }
  return isDeepStrictEqual(merged, saved) ? undefined : merged
}

function missingItem () {
  return new ItemWriteError('NOT_FOUND', 'Inventory item not found')
}

function missingReference () {
  return new ItemWriteError('UNPROCESSABLE_CONTENT', 'An owner, checkout member, or category no longer exists')
}

export function createItemWriter (database: Database) {
  async function transact<Result> (
    run: (transaction: Prisma.TransactionClient) => Promise<Result>,
    autoNumber = false
  ): Promise<Result> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await database.$transaction(run, { isolationLevel: 'Serializable' })
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || attempt >= 4) throw error
        if (error.code !== 'P2034' && !(autoNumber && error.code === 'P2002')) throw error
      }
    }
  }

  async function create (input: CreateItemInput): Promise<CreateItemOutput> {
    try {
      return await transact(async transaction => {
        const { metadata, name, ownershipPolicy, source, status, type } = input
        if (input.inventoryNumber !== undefined && await transaction.item.findUnique({
          select: { id: true }, where: { inventoryNumber: input.inventoryNumber },
        })) {
          throw new ItemWriteError('CONFLICT', 'Inventory number is already in use')
        }

        const last = input.inventoryNumber === undefined
          ? await transaction.item.findFirst({ orderBy: { inventoryNumber: 'desc' }, select: { inventoryNumber: true } })
          : null
        const inventoryNumber = input.inventoryNumber ?? (last?.inventoryNumber ?? 0) + 1
        if (inventoryNumber > 999_999) throw new ItemWriteError('CONFLICT', 'No inventory numbers remain')
        const ownerId = await resolveOwner(transaction, input)
        if (!type || !ownershipPolicy) {
          throw new ItemWriteError('UNPROCESSABLE_CONTENT', 'New items require a type and ownership policy')
        }

        const { categoryId, warning } = await resolveCategory(transaction, input.categoryLabel)
        const { id } = await transaction.item.create({
          data: {
            Categories: categoryId ? { connect: { id: categoryId } } : undefined,
            checkedOutById: input.checkedOutById,
            inventoryNumber,
            location: input.location,
            name,
            ownerId,
            ownershipPolicy,
            qty: type === 'Serialized' ? 1 : null,
            rawMetadata: source && metadata ? { [source]: metadata } : undefined,
            status,
            type,
          },
          select: { id: true },
        })
        return { action: 'created', id, inventoryNumber, warning }
      }, input.inventoryNumber === undefined)
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') throw new ItemWriteError('CONFLICT', 'Inventory number is already in use')
        if (error.code === 'P2003' || error.code === 'P2025') throw missingReference()
      }
      throw error
    }
  }

  async function update (input: UpdateItemInput): Promise<UpdateItemOutput> {
    try {
      return await transact(async transaction => {
        const existing = await transaction.item.findUnique({
          include: { Categories: { select: { id: true } } },
          where: { inventoryNumber: input.inventoryNumber },
        })
        if (!existing) throw missingItem()

        const ownerId = await resolveOwner(transaction, input)
        const { categoryId, warning } = await resolveCategory(transaction, input.categoryLabel)
        const newCategory = categoryId && !existing.Categories.some(category => category.id === categoryId)
        const data = {
          Categories: newCategory ? { connect: { id: categoryId } } : undefined,
          checkedOutById: input.checkedOutById === existing.checkedOutById ? undefined : input.checkedOutById,
          location: input.location === existing.location ? undefined : input.location,
          name: input.name === existing.name ? undefined : input.name,
          ownerId: ownerId === existing.ownerId ? undefined : ownerId,
          ownershipPolicy: input.ownershipPolicy === existing.ownershipPolicy ? undefined : input.ownershipPolicy,
          qty: input.type && input.type !== existing.type ? (input.type === 'Serialized' ? 1 : null) : undefined,
          rawMetadata: mergeMetadata(existing.rawMetadata, input),
          status: input.status === existing.status ? undefined : input.status,
          type: input.type === existing.type ? undefined : input.type,
        }
        if (Object.values(data).every(value => value === undefined)) {
          return { action: 'unchanged', id: existing.id, warning }
        }

        await transaction.item.update({ data, where: { id: existing.id } })
        return { action: 'updated', id: existing.id, warning }
      })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2003') throw missingReference()
        if (error.code === 'P2025') {
          const existing = await database.item.findUnique({
            select: { id: true },
            where: { inventoryNumber: input.inventoryNumber },
          })
          if (!existing) throw missingItem()
          throw missingReference()
        }
      }
      throw error
    }
  }

  async function remove (inventoryNumber: number): Promise<{ id: string }> {
    try {
      return await database.item.delete({ select: { id: true }, where: { inventoryNumber } })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2003') throw new ItemWriteError('CONFLICT', 'Item has dependent records')
        if (error.code === 'P2025') throw missingItem()
      }
      throw error
    }
  }

  return { create, remove, update }
}
