import { notFound, permanentRedirect } from 'next/navigation'

import { InventoryPage } from '../../components/inventory-page'
import { getItem, itemPath } from '../../lib/item-editor'

export default async function ItemPage ({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9]{1,6}$/.test(id)) notFound()
  const number = Number(id)
  if (id.length < 6) permanentRedirect(itemPath(number))

  const origin = new URL(process.env.API_ORIGIN || 'http://127.0.0.1:3002').origin
  const details = await getItem(number, { origin }).catch(() => {})

  return <InventoryPage initialItem={details === undefined ? undefined : { details, number }} />
}
