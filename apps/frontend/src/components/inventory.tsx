'use client'

import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowDownUp, ArrowUp, Search } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'

import type { SortColumn, Sorting } from '../lib/items'

import { getItems, maxSearchLength, nextSorting } from '../lib/items'

const columns = [
  { key: 'inventoryNumber', label: 'Инвентарный номер' },
  { key: 'name', label: 'Название' },
  { key: 'description', label: 'Описание' },
] satisfies { key: SortColumn, label: string }[]

const focusClass = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const paginationButtonClass = `min-h-9 rounded-md border px-3 text-sm enabled:hover:bg-muted disabled:opacity-50 ${focusClass}`

export function Inventory () {
  const [queryClient] = useState(() => new QueryClient())

  return (
    <QueryClientProvider client={queryClient}>
      <InventoryTable />
    </QueryClientProvider>
  )
}

function InventoryTable () {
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
    }, 250)
    return () => clearTimeout(timer)
  }, [term])

  const items = useQuery({
    queryFn: ({ signal }) => getItems(search, sorting, page, signal),
    queryKey: ['items', request],
    retry: false,
  })
  const isLoading = items.isPending || term !== search
  const currentPage = items.data?.page ?? page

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
    rows = items.data.items.map((item) => (
      <tr className='border-b hover:bg-muted/50' key={item.id}>
        <td className='whitespace-nowrap px-4 py-3 font-mono tabular-nums'>{item.inventoryNumber}</td>
        <td className='px-4 py-3 font-medium [overflow-wrap:anywhere]'>{item.name}</td>
        <td className='px-4 py-3 text-muted-foreground [overflow-wrap:anywhere]'>{item.description || '—'}</td>
      </tr>
    ))
  }

  return (
    <section aria-label='Список компонентов' className='space-y-4'>
      <div className='relative max-w-md'>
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
      {items.isRefetchError && term === search && (
        <p className='text-sm text-muted-foreground' role='status'>
          Не удалось обновить список. Показаны последние загруженные данные.
        </p>
      )}
      <div aria-busy={isLoading} className='overflow-x-auto rounded-lg border'>
        <table className='w-full text-sm'>
          <caption className='sr-only'>Компоненты в инвентаре</caption>
          <thead className='border-b bg-muted/50 text-muted-foreground'>
            <tr>
              {columns.map(({ key, label }) => {
                const active = sorting.column === key
                const order = sorting.direction === 'asc' ? 'ascending' : 'descending'
                const Icon = active ? (sorting.direction === 'asc' ? ArrowUp : ArrowDown) : ArrowDownUp
                return (
                  <th aria-sort={active ? order : undefined} className='px-2 text-left' key={key} scope='col'>
                    <button
                      className={`inline-flex min-h-10 items-center gap-2 rounded-md px-2 text-left font-medium hover:text-foreground ${focusClass}`}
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
      <nav aria-label='Навигация по страницам' className='flex flex-wrap items-center justify-end gap-3'>
        <button
          className={paginationButtonClass}
          disabled={isLoading || currentPage <= 1}
          onClick={() => setRequest((current) => ({ ...current, page: currentPage - 1 }))}
          type='button'
        >
          Назад
        </button>
        <span className='text-sm tabular-nums text-muted-foreground' role='status'>Страница {currentPage}</span>
        <button
          className={paginationButtonClass}
          disabled={isLoading || !items.data?.hasNextPage}
          onClick={() => setRequest((current) => ({ ...current, page: currentPage + 1 }))}
          type='button'
        >
          Вперёд
        </button>
      </nav>
    </section>
  )
}

function MessageRow ({ children }: { children: ReactNode }) {
  return (
    <tr>
      <td className='p-6 text-center text-muted-foreground' colSpan={columns.length}>{children}</td>
    </tr>
  )
}
