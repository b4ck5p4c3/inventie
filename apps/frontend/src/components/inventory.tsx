'use client'

import { keepPreviousData, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowDownUp, ArrowUp, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState } from 'react'

import type { ItemDetails } from '../lib/item-editor'
import type { Item, SortColumn, Sorting } from '../lib/items'

import { formatInventoryNumber, itemPath } from '../lib/item-editor'
import { getItems, maxSearchLength, nextSorting, statusLabels } from '../lib/items'
import { ItemViewer } from './item-editor'

const columns = [
  { key: 'inventoryNumber', label: '#' },
  { key: 'name', label: 'Название', width: 'w-[21%]' },
  { key: 'description', label: 'Описание' },
  { key: 'location', label: 'Местоположение', width: 'w-[14%]' },
  { key: 'owner', label: 'Owner', width: 'w-[10%]' },
  { key: 'checkedOutBy', label: 'Checked out', width: 'w-[11%]' },
  { key: 'status', label: 'Статус', width: 'w-[10%]' },
] satisfies { key: SortColumn, label: string, width?: string }[]

const focusClass = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const paginationButtonClass = `pagination-button ${focusClass}`

type InitialItem = { details: ItemDetails | null, number: number }

export function Inventory ({ initialItem }: { initialItem?: InitialItem | undefined }) {
  const [queryClient] = useState(() => new QueryClient())

  return (
    <QueryClientProvider client={queryClient}>
      <InventoryTable initialItem={initialItem} />
    </QueryClientProvider>
  )
}

function InventoryTable ({ initialItem }: { initialItem?: InitialItem | undefined }) {
  const pathname = usePathname()
  const selected = /^\/[0-9]{6}$/.test(pathname) ? Number(pathname.slice(1)) : null
  const openedPath = useRef<string>(null)

  function openItem (number: number) {
    openedPath.current = itemPath(number)
    globalThis.history.pushState(null, '', openedPath.current)
  }

  function closeItem () {
    if (pathname !== globalThis.location.pathname) return
    if (openedPath.current === pathname) globalThis.history.back()
    else globalThis.history.replaceState(null, '', '/')
  }

  const [input, setInput] = useState('')
  const [request, setRequest] = useState<{ page: number, search: string, sorting: Sorting }>({
    page: 1,
    search: '',
    sorting: { column: 'inventoryNumber', direction: 'asc' },
  })
  const { page, search, sorting } = request
  const term = input.trim()

  useEffect(() => {
    const timer = setTimeout(() => {
      setRequest((current) => current.search === term ? current : { ...current, page: 1, search: term })
    }, 300)
    return () => clearTimeout(timer)
  }, [term])

  const items = useQuery({
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => getItems(search, sorting, page, signal),
    queryKey: ['items', request],
    retry: false,
  })
  const isLoading = items.isPending
  const canNavigate = !isLoading && !items.isPlaceholderData && term === search
  const currentPage = items.data?.page ?? page

  const pagination = {
    canGoNext: canNavigate && Boolean(items.data?.hasNextPage),
    canGoPrevious: canNavigate && currentPage > 1,
    onPageChange: (nextPage: number) => setRequest(current => ({ ...current, page: nextPage })),
    page: currentPage,
    totalPages: items.data?.totalPages,
  }

  let rows
  if (isLoading) {
    rows = <MessageRow><span role='status'>Загрузка…</span></MessageRow>
  } else if (items.data === undefined) {
    rows = (
      <MessageRow>
        <p role='alert'>Не удалось загрузить компоненты.</p>
        <button
          className={`mt-2 rounded-md underline underline-offset-4 ${focusClass}`}
          onClick={() => { items.refetch() }}
          type='button'
        >
          Повторить
        </button>
      </MessageRow>
    )
  } else if (items.data.items.length === 0) {
    rows = (
      <MessageRow>
        <span className='text-foreground/70' role='status'>
          {currentPage > 1 ? 'На этой странице нет компонентов.' : (search ? 'По вашему запросу ничего не найдено.' : 'База пока не заполнена.')}
        </span>
      </MessageRow>
    )
  } else {
    rows = items.data.items.map(item => (
      <ItemRow item={item} key={item.id} onOpen={() => openItem(item.inventoryNumber)} />
    ))
  }

  return (
    <section aria-label='Список компонентов' className='flex flex-col gap-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='relative w-full max-w-md'>
          <Search aria-hidden='true' className='pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground' />
          <input
            aria-label='Поиск по номеру, названию или описанию'
            className={`h-9 w-full rounded-md border border-input bg-transparent pl-9 pr-3 text-sm shadow-sm ${focusClass}`}
            maxLength={maxSearchLength}
            onChange={(event) => setInput(event.target.value)}
            placeholder='Номер, название или описание'
            type='search'
            value={input}
          />
        </div>
        <Pagination label='Навигация над таблицей' {...pagination} />
      </div>
      {items.isRefetchError && term === search && (
        <p className='text-sm text-muted-foreground' role='status'>
          Не удалось обновить список. Показаны последние загруженные данные.
        </p>
      )}
      <div aria-busy={isLoading || items.isPlaceholderData} className='overflow-x-auto rounded-lg border'>
        <table className='w-full min-w-[72rem] table-fixed text-sm'>
          <caption className='sr-only'>Компоненты в инвентаре</caption>
          <colgroup>
            {columns.map(({ key, width }) => (
              <col className={key === 'inventoryNumber' ? 'w-[calc(7ch+1.5rem)] font-mono' : width} key={key} />
            ))}
          </colgroup>
          <thead className='border-b bg-muted/50 text-muted-foreground'>
            <tr>
              {columns.map(({ key, label }) => {
                const active = sorting.column === key
                const order = sorting.direction === 'asc' ? 'ascending' : 'descending'
                const Icon = active ? (sorting.direction === 'asc' ? ArrowUp : ArrowDown) : ArrowDownUp
                return (
                  <th aria-sort={active ? order : undefined} className='px-3 text-left' key={key} scope='col'>
                    <button
                      aria-label={key === 'inventoryNumber' ? 'Инвентарный номер' : undefined}
                      className={`inline-flex h-10 max-w-full items-center gap-1 whitespace-nowrap rounded-md text-left font-medium hover:text-foreground ${focusClass}`}
                      onClick={() => setRequest((current) => ({
                        ...current,
                        page: 1,
                        sorting: nextSorting(current.sorting, key),
                      }))}
                      type='button'
                    >
                      {label}
                      <Icon aria-hidden='true' className='size-3.5 shrink-0' />
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody className='[&_tr:last-child]:border-0'>{rows}</tbody>
        </table>
      </div>
      <Pagination label='Навигация под таблицей' {...pagination} />
      {selected !== null && <ItemViewer
        initialData={initialItem?.number === selected ? initialItem.details : undefined}
        key={selected} number={selected} onClose={closeItem}
                            />}
    </section>
  )
}

function ItemRow ({ item, onOpen }: { item: Item, onOpen: () => void }) {
  const number = formatInventoryNumber(item.inventoryNumber)

  return (
    <tr className='cursor-pointer border-b hover:bg-muted/50' onClick={onOpen}>
      <ItemCell className='font-mono tabular-nums' value={number} />
      <td className='h-10 px-3 py-0'>
        <button className={`block w-full truncate rounded text-left font-medium ${focusClass}`} title={item.name} type='button'>
          {item.name}
        </button>
      </td>
      <ItemCell value={item.description} />
      <ItemCell value={item.location} />
      <ItemCell value={item.owner ? `@${item.owner}` : null} />
      <ItemCell value={item.checkedOutBy ? `@${item.checkedOutBy}` : null} />
      <ItemCell value={statusLabels[item.status]} />
    </tr>
  )
}

function ItemCell ({ className = 'text-muted-foreground', value }: { className?: string, value: null | string }) {
  return (
    <td className='h-10 px-3 py-0'>
      <span className={`block truncate ${className}`} title={value || undefined}>{value || '—'}</span>
    </td>
  )
}

function Pagination ({ canGoNext, canGoPrevious, label, onPageChange, page, totalPages }: {
  canGoNext: boolean
  canGoPrevious: boolean
  label: string
  onPageChange: (page: number) => void
  page: number
  totalPages: number | undefined
}) {
  return (
    <nav aria-label={label} className='ml-auto flex items-center justify-end gap-2'>
      <button
        aria-label='Предыдущая страница'
        className={paginationButtonClass}
        disabled={!canGoPrevious}
        onClick={() => onPageChange(page - 1)}
        type='button'
      >
        <ChevronLeft aria-hidden='true' className='size-4' />
      </button>
      <span aria-live='polite' className='pagination-count'>стр. {page} на {totalPages ?? '…'}</span>
      <button
        aria-label='Следующая страница'
        className={paginationButtonClass}
        disabled={!canGoNext}
        onClick={() => onPageChange(page + 1)}
        type='button'
      >
        <ChevronRight aria-hidden='true' className='size-4' />
      </button>
    </nav>
  )
}

function MessageRow ({ children }: { children: ReactNode }) {
  return (
    <tr>
      <td className='p-6 text-center text-muted-foreground' colSpan={columns.length}>{children}</td>
    </tr>
  )
}
