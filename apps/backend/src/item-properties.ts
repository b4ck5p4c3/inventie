import type { Prisma } from '@bksp/inventie-db'

import type { ItemDetail } from './items.contract.js'

export const attributePropertySelect = {
  Attribute: { select: { name: true, slug: true, type: true } },
  enumValue: true,
  numberRangeFromValue: true,
  numberRangeToValue: true,
  numberValue: true,
  stringValue: true,
} satisfies Prisma.ItemAttributeValueSelect

type AttributeProperty = Prisma.ItemAttributeValueGetPayload<{ select: typeof attributePropertySelect }>

const hiddenLabels = new Set([
  'bksp inventie no', 'categories', 'category', 'category id', 'category ids', 'category label',
  'checked out by', 'checked out by id', 'created at', 'description', 'description override', 'id', 'inventory number',
  'item', 'lease due date', 'location', 'logto id', 'model', 'name', 'next inventory number', 'owner',
  'owner id', 'ownership policy', 'owner username', 'owner w color status', 'properties', 'provider', 'qty',
  'quantity', 'raw metadata', 'rsvd for checked out by whom', 'source', 'thumbnail url', 'updated at', 'where',
])
const mappedCsvStatuses = new Set(['used in project', 'vacant', 'written off'])
const labelerFields = { datasheet: 'Datasheet', url: 'Product URL' }

function labelKey (label: string): string {
  return label.normalize('NFKC').replaceAll(/(\p{Ll})(\p{Lu})/gu, '$1 $2').toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function isDisplayLabel (label: string): boolean {
  const key = labelKey(label)
  return !label.startsWith('_') && key !== '' && !hiddenLabels.has(key) &&
    !/^(?:access |api |auth |refresh )?(?:token|secret|password|api key|credentials?)$/.test(key)
}

function asObject (value: Prisma.JsonValue | undefined): Prisma.JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined
}

function attributeValue (attribute: AttributeProperty): Prisma.JsonValue {
  switch (attribute.Attribute.type) {
    case 'Enum': { return attribute.enumValue
    }
    case 'Number': { return finiteNumber(attribute.numberValue)
    }
    case 'NumberRange': {
      const from = finiteNumber(attribute.numberRangeFromValue)
      const to = finiteNumber(attribute.numberRangeToValue)
      return from === null && to === null ? null : { from, to }
    }
    case 'String': { return attribute.stringValue
    }
  }
}

function finiteNumber (value: null | number): null | number {
  return Number.isFinite(value) ? value : null
}

export function resolveProperties (
  rawMetadata: Prisma.JsonValue,
  attributes: AttributeProperty[],
  hasLinkedCategories: boolean
): ItemDetail['properties'] {
  const properties: ItemDetail['properties'] = []
  const seen = new Set<string>()

  function add (rawLabel: string, value: Prisma.JsonValue | undefined, alias?: string) {
    const label = rawLabel.trim()
    if (!isDisplayLabel(label) || value === null || value === undefined ||
      (typeof value === 'string' && !value.trim()) || (typeof value === 'object' && Object.keys(value).length === 0)) return

    const keys = alias ? [labelKey(label), labelKey(alias)] : [labelKey(label)]
    if (keys.some(key => key && seen.has(key))) return
    for (const key of keys) if (key) seen.add(key)
    // Prisma's JSON object type permits undefined keys, which JSON persisted by the database cannot contain.
    properties.push({ label, value: value as ItemDetail['properties'][number]['value'] })
  }

  // Prefer normalized values over imported copies, then prefer labeler data over the CSV.
  for (const attribute of attributes) add(attribute.Attribute.name, attributeValue(attribute), attribute.Attribute.slug)

  const metadata = asObject(rawMetadata)
  const labeler = asObject(metadata?.labeler)
  for (const [key, label] of Object.entries(labelerFields)) add(label, labeler?.[key], key)
  for (const [label, value] of Object.entries(asObject(labeler?.properties) ?? {})) add(label, value)
  for (const [label, value] of Object.entries(asObject(metadata?.csv) ?? {})) {
    const key = labelKey(label)
    if (key === 'category' && !hasLinkedCategories && typeof value === 'string' && value.trim()) {
      properties.push({ label: 'Category', value: value.trim() })
      continue
    }
    if (key === 'type' || (key === 'status' && typeof value === 'string' && mappedCsvStatuses.has(value.trim().toLowerCase()))) continue
    add(label, value)
  }

  return properties
}
