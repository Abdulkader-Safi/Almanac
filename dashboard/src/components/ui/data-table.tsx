'use client'

import {
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type SortFn,
  type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

import { Button } from './button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table'

type Value = string | number | null
/** What a cell shows and what it sorts by. Plain text and numbers are both at once. */
export type Cell = string | number | { show: ReactNode; sort?: Value; title?: string }
export type Row = { key: string | number; cells: Cell[] }
export type Column = {
  head: string
  /** The width. One column has none and takes the rest. Cells have 8px of padding each side, 16px at the edges. */
  width?: string
  /** For the cells and the head, such as `max-sm:hidden`. */
  className?: string
  /** For the cells only. */
  cell?: string
  right?: boolean
  /** The order of the first click. Without it numbers start at the most and text at A. */
  first?: 'asc' | 'desc'
  /** For a column of buttons or links: no sorting, and only screen readers get its name. */
  bare?: boolean
}
/** For a table with one page of its rows in hand. Its order and page are in the address. */
export type Remote = {
  path: string
  /** The rest of the address, which stays. */
  query: string
  page: number
  total: number
  sort: { column: number; desc: boolean } | null
  summary?: string
}

const features = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
})
type Features = typeof features

const valueOf = (cell: Cell | undefined) =>
  (typeof cell === 'object' ? cell.sort : cell) ?? undefined // TanStack keeps undefined last
const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
const compare: SortFn<Features, Row> = (a, b, id) => {
  const [x, y] = [a.getValue<string | number>(id), b.getValue<string | number>(id)]
  return typeof x === 'number' && typeof y === 'number'
    ? x - y
    : order.compare(String(x), String(y))
}

/** The dashboard's one table: shadcn's look, TanStack's sorting and pages. */
export function DataTable({
  columns,
  rows,
  size = 10,
  label,
  className,
  row: rowClass = 'h-11',
  resetKey = '',
  remote,
}: {
  columns: Column[]
  rows: Row[]
  /** Rows on a page. */
  size?: number
  label?: string
  className?: string
  /** The height of a row. */
  row?: string
  /** Goes back to the first page when it changes, for filters. */
  resetKey?: string
  remote?: Remote
}) {
  const router = useRouter()
  const [busy, start] = useTransition()
  const [sorted, setSorted] = useState<SortingState>([])
  const [at, setAt] = useState({ page: 0, key: resetKey })

  const go = (sorting: SortingState, page: number) => {
    const query = new URLSearchParams(remote!.query)
    if (sorting[0]) query.set('sort', `${sorting[0].desc ? '-' : ''}${sorting[0].id}`)
    if (page) query.set('page', String(page + 1))
    start(() => router.push(`${remote!.path}?${query}`, { scroll: false }))
  }
  const last = Math.max(0, Math.ceil((remote?.total ?? rows.length) / size) - 1)
  const pageIndex = remote ? remote.page - 1 : at.key === resetKey ? Math.min(at.page, last) : 0
  const sorting: SortingState = remote
    ? remote.sort
      ? [{ id: String(remote.sort.column), desc: remote.sort.desc }]
      : []
    : sorted
  const turn = (page: number) => (remote ? go(sorting, page) : setAt({ page, key: resetKey }))

  const defs = useMemo(
    () =>
      columns.map(({ first, bare }, i): ColumnDef<Features, Row> => ({
        id: String(i),
        accessorFn: ({ cells }) => valueOf(cells[i]),
        enableSorting: !bare,
        sortFn: compare,
        sortUndefined: 'last',
        sortDescFirst: first
          ? first === 'desc'
          : rows.some(({ cells }) => typeof valueOf(cells[i]) === 'number'),
      })),
    [columns, rows],
  )
  const table = useTable({
    features,
    columns: defs,
    data: rows,
    getRowId: ({ key }) => String(key),
    state: { sorting, pagination: { pageIndex, pageSize: size } },
    enableMultiSort: false,
    // Rows come in anew after every change, and that must not turn the page.
    autoResetPageIndex: false,
    manualSorting: Boolean(remote),
    manualPagination: Boolean(remote),
    rowCount: remote?.total,
    onSortingChange: (change) => {
      const next = typeof change === 'function' ? change(sorting) : change
      if (remote) return go(next, 0)
      setSorted(next)
      setAt({ page: 0, key: resetKey })
    },
  })
  const total = remote?.total ?? rows.length
  const from = pageIndex * size
  const number = (n: number) => n.toLocaleString('en')

  return (
    <>
      <Table label={label} className={className} aria-busy={busy}>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map(({ column }, i) => {
                const { head, width, className, right, bare } = columns[i]
                const now = column.getIsSorted()
                const Icon = now ? (now === 'desc' ? ArrowDown : ArrowUp) : ChevronsUpDown
                return (
                  <TableHead
                    key={column.id}
                    className={cn(width, right && 'text-right', className)}
                    aria-sort={
                      bare
                        ? undefined
                        : now
                          ? now === 'desc'
                            ? 'descending'
                            : 'ascending'
                          : 'none'
                    }
                  >
                    {bare ? (
                      <span className="sr-only">{head}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={column.getToggleSortingHandler()}
                        className={cn(
                          'relative inline-flex h-8.5 cursor-pointer items-center gap-0.5 hover:text-foreground focus-visible:-outline-offset-2',
                          now && 'text-foreground',
                        )}
                      >
                        {head}
                        {/* Numbers keep their right edge, so there the arrow goes in the space before them. */}
                        <Icon
                          aria-hidden
                          className={cn(
                            'size-3 shrink-0',
                            right && 'absolute right-full mr-0.5',
                            !now && 'opacity-60',
                          )}
                        />
                      </button>
                    )}
                  </TableHead>
                )
              })}
            </tr>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map(({ id, original }) => (
            <TableRow key={id} className={rowClass}>
              {original.cells.map((one, i) => {
                const { right, className, cell } = columns[i]
                const rich = typeof one === 'object'
                return (
                  <TableCell
                    key={i}
                    title={rich ? one.title : typeof one === 'string' ? one : undefined}
                    className={cn(right && 'text-right tabular-nums', className, cell)}
                  >
                    {rich ? one.show : typeof one === 'number' ? number(one) : one}
                  </TableCell>
                )
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.length > 0 && (remote || total > size) && (
        <div className="flex h-11 items-center gap-2 border-t bg-muted pr-3 pl-4">
          <p aria-live="polite" className="flex-1 text-muted-foreground">
            {remote?.summary ??
              `${number(from + 1)} to ${number(Math.min(from + size, total))} of ${number(total)}`}
          </p>
          {[
            { name: 'Previous', to: pageIndex - 1, on: pageIndex > 0 },
            { name: 'Next', to: pageIndex + 1, on: pageIndex < last },
          ].map(({ name, to, on }) => (
            <Button
              key={name}
              variant="outline"
              size="sm"
              disabled={!on}
              aria-label={label && `${name} page: ${label}`}
              onClick={() => turn(to)}
            >
              {name}
            </Button>
          ))}
        </div>
      )}
    </>
  )
}
