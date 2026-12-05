import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, CheckCircle2, Flag, HandCoins, TrendingUp, Vault, XCircle } from 'lucide-react'
import { useData } from '../context/DataContext'
import type { ActivityEvent } from '../lib/types'
import { campaignPhase } from '../lib/types'
import { fmtDate, fmtEth } from '../lib/utils'
import { EmptyState, NotDeployed, Skeleton } from '../components/ui'

export default function Dashboard() {
  const { campaigns, totals, loading, fetchActivity } = useData()
  const [recent, setRecent] = useState<ActivityEvent[]>([])
  const [actLoading, setActLoading] = useState(true)

  useEffect(() => { fetchActivity().then(e => setRecent(e.slice(0, 8))).catch(() => setRecent([])).finally(() => setActLoading(false)) }, [fetchActivity, campaigns.length])

  const counts = {
    active: campaigns.filter(c => campaignPhase(c) === 'active').length,
    goal: campaigns.filter(c => campaignPhase(c) === 'goal-reached').length,
    missed: campaigns.filter(c => campaignPhase(c) === 'ended-missed').length,
    finalized: campaigns.filter(c => c.status === 1).length,
  }

  const cards = [
    { label: 'Total donated', value: `${fmtEth(totals.donated)} ETH`, icon: HandCoins, cls: 'bg-primary-soft text-primary' },
    { label: 'Allocated', value: `${fmtEth(totals.allocated)} ETH`, icon: Flag, cls: 'bg-amber-100 text-amber-700' },
    { label: 'Disbursed', value: `${fmtEth(totals.disbursed)} ETH`, icon: TrendingUp, cls: 'bg-emerald-100 text-emerald-700' },
    { label: 'Refunded', value: `${fmtEth(totals.refunded)} ETH`, icon: XCircle, cls: 'bg-red-100 text-red-600' },
    { label: 'In escrow now', value: `${fmtEth(totals.escrow)} ETH`, icon: Vault, cls: 'bg-navy text-white' },
    { label: 'Campaigns', value: String(campaigns.length), icon: CheckCircle2, cls: 'bg-slate-100 text-navy' },
  ]

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-black tracking-tight text-navy sm:text-4xl">Dashboard</h1>
      <p className="mt-2 text-slate-500">Live global state, computed directly from the DonationTracker contract.</p>
      <NotDeployed />
      <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-3">
        {loading ? Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-32" />) : cards.map(c => (
          <div key={c.label} className="rounded-3xl border border-slate-100 bg-white p-6 shadow-card">
            <span className={`grid h-11 w-11 place-items-center rounded-2xl ${c.cls}`}><c.icon className="h-5 w-5" /></span>
            <p className="mt-4 text-2xl font-black text-navy">{c.value}</p>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-5">
        <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-card lg:col-span-2">
          <h2 className="font-bold text-navy">Campaigns by status</h2>
          <ul className="mt-4 space-y-3 text-sm">
            <li className="flex justify-between"><span className="text-slate-500">Active</span><strong>{counts.active}</strong></li>
            <li className="flex justify-between"><span className="text-slate-500">Goal reached</span><strong>{counts.goal}</strong></li>
            <li className="flex justify-between"><span className="text-slate-500">Ended — goal missed (refunds open)</span><strong>{counts.missed}</strong></li>
            <li className="flex justify-between"><span className="text-slate-500">Finalized</span><strong>{counts.finalized}</strong></li>
          </ul>
          <div className="mt-6 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
            <p className="font-semibold text-navy">Escrow overview</p>
            <p className="mt-1">Of {fmtEth(totals.donated)} ETH donated, {fmtEth(totals.disbursed)} ETH has been disbursed and {fmtEth(totals.refunded)} ETH refunded. <strong className="text-navy">{fmtEth(totals.escrow)} ETH</strong> is still locked in the contract.</p>
          </div>
        </div>
        <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-card lg:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-bold text-navy"><Activity className="h-5 w-5 text-primary" /> Recent activity</h2>
            <Link to="/activity" className="text-sm font-semibold text-primary hover:underline">Full feed →</Link>
          </div>
          <div className="mt-4 space-y-1">
            {actLoading ? <Skeleton className="h-40" /> : recent.length === 0 ? <EmptyState title="No activity yet" body="On-chain events will appear here as soon as campaigns are created and funded." /> : recent.map(e => (
              <div key={e.key} className="flex items-start justify-between gap-4 rounded-xl px-3 py-2.5 hover:bg-slate-50">
                <p className="text-sm text-slate-700">{e.text}</p>
                <span className="whitespace-nowrap text-xs text-slate-400">{e.timestamp ? fmtDate(e.timestamp) : `Block ${e.blockNumber}`}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
