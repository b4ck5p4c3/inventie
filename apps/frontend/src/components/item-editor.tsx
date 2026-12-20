'use client'

import { useQuery } from '@tanstack/react-query'
import { useLayoutEffect, useRef } from 'react'

import type { ItemDetails } from '../lib/item-editor'

import { formatInventoryNumber, getItem } from '../lib/item-editor'
import { statusLabels } from '../lib/items'

const dates = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Moscow' })
const itemTypes: Record<string, string> = { NonSerialized: 'Несерийный', Serialized: 'Серийный' }
const policies: Record<string, string> = { FreeUse: 'Свободно', Private: 'Личное', Shared: 'Общее' }

export function ItemViewer ({ initialData, number, onClose }: {
  initialData: ItemDetails | null | undefined
  number: number
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const query = useQuery({
    initialData,
    queryFn: ({ signal }) => getItem(number, { signal }),
    queryKey: ['item', number],
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: 30_000,
  })

  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    element.removeAttribute('open')
    element.showModal()
    return () => element.close()
  }, [])

  const item = query.data
  return (
    <dialog
      aria-labelledby='item-view-title'
      className='item-dialog'
      onCancel={event => { event.preventDefault(); onClose() }}
      open={initialData !== undefined}
      ref={dialog}
    >
      <div className='flex h-full flex-col'>
        <header className='shrink-0 border-b px-5 py-4'>
          <h2 className='font-mono text-xl font-semibold' id='item-view-title'>#{formatInventoryNumber(number)}</h2>
          {item && (
            <dl className='mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground'>
              <div><dt className='inline'>Создано: </dt><dd className='inline'>{dates.format(new Date(item.createdAt))}</dd></div>
              <div><dt className='inline'>Обновлено: </dt><dd className='inline'>{dates.format(new Date(item.updatedAt))}</dd></div>
            </dl>
          )}
        </header>
        <div aria-busy={query.isPending} className='min-h-0 flex-1 overflow-y-auto p-5'>
          {item
            ? <ItemInformation item={item} />
            : (
              <div className='grid h-full place-content-center text-sm text-muted-foreground'>
                {query.isPending
                  ? <p role='status'>Загрузка карточки…</p>
                  : <p role='alert'>{query.isError ? 'Не удалось загрузить карточку.' : 'Позиция не найдена.'}</p>}
              </div>
              )}
        </div>
        <form className='flex shrink-0 justify-end border-t px-5 py-3' onSubmit={event => { event.preventDefault(); onClose() }}>
          <button aria-keyshortcuts='Enter Escape' className='editor-button' type='submit'>
            Ок <kbd aria-hidden='true' className='editor-keycap'>Enter</kbd>
          </button>
        </form>
      </div>
    </dialog>
  )
}

function ItemInformation ({ item }: { item: ItemDetails }) {
  const showStatus = item.type !== 'NonSerialized' || item.status !== 'Available'
  const fields = [
    ['Название', item.name],
    ['Статус', showStatus ? statusLabels[item.status] : null, true],
    ['Местоположение', item.location?.trim(), true],
    ['Владелец', item.owner?.trim() ? `@${item.owner.trim()}` : null, true],
    ['Кому выдано', item.checkedOutBy?.trim() ? `@${item.checkedOutBy.trim()}` : null, true],
    ['Срок возврата', item.leaseDueDate ? dates.format(new Date(item.leaseDueDate)) : null, true],
    ['Тип', itemTypes[item.type] ?? item.type],
    ['Правила использования', policies[item.ownershipPolicy] ?? item.ownershipPolicy],
    ['Количество', item.qty, true],
    ['Категории', item.categories.map(category => category.label.trim()).filter(Boolean).join(', '), true],
    ['URL изображения', item.thumbnailUrl?.trim(), true],
  ] as const

  return (
    <>
      <dl className='space-y-2 text-sm'>
        {fields.map(([label, value, hideWhenEmpty]) => hideWhenEmpty && (value == null || value === '')
          ? null
          : <Detail key={label} label={label} value={value} />)}
      </dl>
      <section aria-labelledby='item-properties-title' className='mt-5'>
        <h3 className='editor-section-title' id='item-properties-title'>Свойства</h3>
        <dl className='space-y-2 text-sm'>
          <Detail label='Описание' value={item.description} />
          {item.properties.map(({ label, value }) => <Detail key={label} label={label} value={value} />)}
        </dl>
      </section>
    </>
  )
}

function Detail ({ label, value }: { label: string, value: unknown }) {
  return (
    <div className='editor-property'>
      <dt>{label}:</dt>
      <dd className='whitespace-pre-wrap'>{linkedText(propertyValue(value) || '—')}</dd>
    </div>
  )
}

function linkedText (text: string) {
  return text.split(/(https?:\/\/[^\s<>"']+)/i).map((part, index) => {
    if (index % 2 === 0) return part

    const url = part.replace(/[.,;!?]+$/, '')
    if (!URL.canParse(url)) return part

    return (
      <span key={index}>
        <a className='editor-link' href={url} rel='noreferrer' target='_blank'>{url}</a>
        {part.slice(url.length)}
      </span>
    )
  })
}

function propertyValue (value: unknown): string {
  if (value === null) return '—'
  if (Array.isArray(value)) return value.map(entry => propertyValue(entry)).join(', ')
  if (typeof value === 'object') return Object.entries(value).map(([key, entry]) => `${key}: ${propertyValue(entry)}`).join('\n')
  return String(value)
}
