import { Suspense, createContext, useContext, useMemo, useState } from 'react'
import { z } from 'zod'
import {
  queryOptions,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { server, sleep } from '../api'
import { ReadyMark, count, useTrack } from '../telemetry'

/**
 * A dashboard whose cost is React work rather than DOM size. Each search param
 * isolates one cost that `<Activity>` can skip on revisits (0 disables it):
 * - `components`: many components with hooks and context, rendering text only.
 * - `rows`: real CPU work in render (generate, filter, sort and aggregate rows).
 * - `fetchMs`: a `useSuspenseQuery` that runs on mount, without a loader.
 */
export const Route = createFileRoute('/expensive')({
  validateSearch: z.object({
    components: z.coerce.number().default(3000),
    rows: z.coerce.number().default(50_000),
    fetchMs: z.coerce.number().default(300),
  }),
  staticData: { measureReady: true },
  component: Dashboard,
})

const presets = [
  ['All costs', {}],
  ['Components only', { rows: 0, fetchMs: 0 }],
  ['Rows only', { components: 0, fetchMs: 0 }],
  ['Query only', { components: 0, rows: 0 }],
] as const

function Dashboard() {
  const { components, rows, fetchMs } = Route.useSearch()
  const mountNo = useTrack('expensive')
  return (
    <section data-testid="dashboard">
      <h1>
        Expensive dashboard (mount #{mountNo}): {components} components, {rows}{' '}
        rows, {fetchMs} ms query
      </h1>
      <p>
        {presets.map(([label, search]) => (
          <span key={label}>
            <Link to="/expensive" search={search}>
              {label}
            </Link>{' '}
          </span>
        ))}
      </p>
      <Suspense fallback={<p data-testid="report-loading">Loading report…</p>}>
        {fetchMs > 0 && <Report fetchMs={fetchMs} />}
        <Metrics count={components} />
        {rows > 0 && <SalesTable rows={rows} />}
        <ReadyMark key={`${components}|${rows}|${fetchMs}`} />
      </Suspense>
    </section>
  )
}

// Fetched on mount by the component, not by a route loader. On a cold
// revisit within `gcTime` the cached report renders at once and refetches in
// the background; hover prerendering starts the first fetch before the click.
const reportQuery = (fetchMs: number) =>
  queryOptions({
    queryKey: ['report', fetchMs],
    queryFn: async () => {
      count('fetch:report')
      await sleep(fetchMs)
      return { version: server.version }
    },
  })

function Report({ fetchMs }: { fetchMs: number }) {
  const { data } = useSuspenseQuery(reportQuery(fetchMs))
  const queryClient = useQueryClient()
  // A mutation: the next mount refetches the report, even within the 1 s
  // minimum `staleTime` of suspense queries.
  const bump = () => {
    server.version++
    void queryClient.invalidateQueries({
      queryKey: ['report'],
      refetchType: 'none',
    })
  }
  return (
    <p data-testid="report" data-version={data.version}>
      Report v{data.version} <button onClick={bump}>Bump server version</button>
    </p>
  )
}

/** Deterministic pseudo-random numbers in [0, 1). */
function random(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}

const metricValues = Array.from({ length: 1000 }, random(7))
const FormatContext = createContext(
  new Intl.NumberFormat('en-US', { notation: 'compact' }),
)

function Metric({ index }: { index: number }) {
  const format = useContext(FormatContext)
  const value = useMemo(() => {
    let sum = 0
    for (let i = index % 97; i < metricValues.length; i += 97) {
      sum += metricValues[i] * 1000
    }
    return format.format(sum)
  }, [format, index])
  // Text only: the cost is React's, not the browser's style and layout.
  return <>{value} </>
}

function Metrics({ count }: { count: number }) {
  const lines = Math.ceil(count / 25)
  return (
    <div className="metrics" data-testid="metrics" data-count={count}>
      {Array.from({ length: lines }, (_, line) => (
        <div key={line}>
          {Array.from({ length: Math.min(25, count - line * 25) }, (_, i) => (
            <Metric key={i} index={line * 25 + i} />
          ))}
        </div>
      ))}
    </div>
  )
}

type Sale = {
  id: number
  region: string
  product: string
  price: number
  qty: number
}
const regions = ['north', 'south', 'east', 'west']
const products = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot']

function generateSales(rows: number): Array<Sale> {
  const next = random(42)
  return Array.from({ length: rows }, (_, id) => ({
    id,
    region: regions[Math.floor(next() * regions.length)],
    product: `${products[Math.floor(next() * products.length)]}-${Math.floor(next() * 500)}`,
    price: Math.round(next() * 10_000) / 100,
    qty: 1 + Math.floor(next() * 20),
  }))
}

type SortKey = 'id' | 'price' | 'qty'

function SalesTable({ rows }: { rows: number }) {
  const [filter, setFilter] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('price')
  const sales = useMemo(() => generateSales(rows), [rows])
  const { visible, totals, buckets } = useMemo(() => {
    const matching = sales.filter((sale) => sale.product.includes(filter))
    const sorted = matching.sort((a, b) => b[sortBy] - a[sortBy])
    const regionTotals = new Map<string, number>()
    const revenue = new Array<number>(200).fill(0)
    for (const sale of sorted) {
      const amount = sale.price * sale.qty
      regionTotals.set(
        sale.region,
        (regionTotals.get(sale.region) ?? 0) + amount,
      )
      revenue[Math.floor((sale.id / sales.length) * revenue.length)] += amount
    }
    return {
      visible: sorted.slice(0, 100),
      totals: [...regionTotals].sort(([a], [b]) => a.localeCompare(b)),
      buckets: revenue,
    }
  }, [sales, filter, sortBy])

  return (
    <div className="card">
      <label>
        Filter products{' '}
        <input
          aria-label="Filter products"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>{' '}
      <label>
        Sort by{' '}
        <select
          aria-label="Sort by"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
        >
          <option value="price">price</option>
          <option value="qty">quantity</option>
          <option value="id">id</option>
        </select>
      </label>
      <p data-testid="region-totals">
        {totals
          .map(([region, total]) => `${region}: ${Math.round(total)}`)
          .join(' · ')}
      </p>
      <RevenueChart buckets={buckets} />
      <div className="scroll-box" data-testid="sales-table">
        <table>
          <tbody>
            {visible.map((sale) => (
              <tr key={sale.id}>
                <td>{sale.id}</td>
                <td>{sale.region}</td>
                <td>{sale.product}</td>
                <td>{sale.price}</td>
                <td>{sale.qty}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function RevenueChart({ buckets }: { buckets: Array<number> }) {
  const [zoom, setZoom] = useState(1)
  const path = useMemo(() => {
    const max = Math.max(...buckets, 1)
    return buckets
      .map(
        (v, i) => `${i ? 'L' : 'M'}${i},${(100 - (v / max) * 100).toFixed(1)}`,
      )
      .join('')
  }, [buckets])
  return (
    <figure>
      <svg
        className="chart"
        viewBox={`0 0 ${buckets.length / zoom} 100`}
        preserveAspectRatio="none"
      >
        <path d={path} vectorEffect="non-scaling-stroke" />
      </svg>
      <button onClick={() => setZoom((z) => z * 2)}>Zoom in</button>{' '}
      <span data-testid="chart-zoom">{zoom}x</span>
    </figure>
  )
}
