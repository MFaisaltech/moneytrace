import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { useData } from '../context/DataContext'
import { campaignPhase } from '../lib/types'
import { campaignTitle } from '../lib/utils'
import CampaignCard from '../components/CampaignCard'
import { EmptyState, NotDeployed, Skeleton } from '../components/ui'

const filters = ['All', 'Active', 'Finalized', 'Goal reached', 'Ended–goal missed', 'Refunds open'] as const
type Filter = typeof filters[number]

export default function Explorer() {
  const { campaigns, loading } = useData()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('All')

  const shown = useMemo(() => campaigns.filter(c => {
    const phase = campaignPhase(c)
    if (filter === 'Active' && !(phase === 'active' || phase === 'goal-reached')) return false
    if (filter === 'Finalized' && c.status !== 1) return false
    if (filter === 'Goal reached' && phase !== 'goal-reached') return false
    if (filter === 'Ended–goal missed' && phase !== 'ended-missed') return false
    if (filter === 'Refunds open' && phase !== 'ended-missed') return false
    const needle = q.trim().toLowerCase()
    if (!needle) return true
    return campaignTitle(c.id).toLowerCase().includes(needle) || String(c.id) === needle || c.creator.toLowerCase().includes(needle)
  }), [campaigns, q, filter])

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-black tracking-tight text-navy sm:text-4xl">Explore campaigns</h1>
      <p className="mt-2 max-w-2xl text-slate-500">Every campaign below is read live from the contract. Titles come from your browser’s local records — on-chain, only a SHA-256 hash of the description exists.</p>
      <NotDeployed />
      <div className="mt-8 flex flex-col gap-4 md:flex-row md:items-center">
        <label className="relative flex-1">
          <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by title, campaign ID, or creator address…" className="w-full rounded-full border border-slate-200 bg-white py-3 pl-11 pr-4 text-sm shadow-soft outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {filters.map(f => (
          <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-4 py-2 text-sm font-semibold ${filter === f ? 'bg-navy text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{f}</button>
        ))}
      </div>
      <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {loading ? Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-56" />)
          : shown.length ? shown.map((c, i) => <CampaignCard key={c.id} campaign={c} index={i} />)
          : <div className="md:col-span-2 lg:col-span-3"><EmptyState title="No campaigns match" body="Try a different search or filter — or create a new campaign to get things moving." /></div>}
      </div>
    </div>
  )
}
