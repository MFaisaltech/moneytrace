import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Copy, Flag, HandCoins, Landmark, PartyPopper, RotateCcw, ShieldCheck } from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import type { ActivityEvent } from '../lib/types'
import { fmtDate, shortHash } from '../lib/utils'
import { EmptyState, NotDeployed, Skeleton } from '../components/ui'

const icons: Record<string, typeof HandCoins> = {
  CampaignCreated: PartyPopper, DonationReceived: HandCoins, FundsAllocated: Flag,
  AllocationApproved: ShieldCheck, FundsDisbursed: Landmark, CampaignFinalized: CheckCircle2, DonationRefunded: RotateCcw,
}
const types = ['All', 'CampaignCreated', 'DonationReceived', 'FundsAllocated', 'AllocationApproved', 'FundsDisbursed', 'CampaignFinalized', 'DonationRefunded']

export default function Activity() {
  const { fetchActivity, campaigns } = useData()
  const toast = useToast()
  const [events, setEvents] = useState<ActivityEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('All')

  useEffect(() => { setLoading(true); fetchActivity().then(setEvents).catch(() => setEvents([])).finally(() => setLoading(false)) }, [fetchActivity, campaigns.length])
  const shown = filter === 'All' ? events : events.filter(e => e.type === filter)

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-black tracking-tight text-navy sm:text-4xl">Transparency feed</h1>
      <p className="mt-2 text-slate-500">Every contract event, straight from chain logs — the public audit trail for FundMe.</p>
      <NotDeployed />
      <div className="mt-6 flex flex-wrap gap-2">
        {types.map(t => <button key={t} onClick={() => setFilter(t)} className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${filter === t ? 'bg-navy text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{t === 'All' ? 'All events' : t}</button>)}
      </div>
      <div className="mt-6 space-y-3">
        {loading ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20" />)
          : shown.length === 0 ? <EmptyState title="No events found" body="Nothing has happened on-chain for this filter yet." />
          : shown.map(e => {
            const Icon = icons[e.type] || CheckCircle2
            return (
              <div key={e.key} className="flex gap-4 rounded-3xl border border-slate-100 bg-white p-5 shadow-card">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary"><Icon className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-700">{e.text}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">{e.type}</span>
                    {e.campaignId !== null && <Link to={`/campaigns/${e.campaignId}`} className="font-semibold text-primary hover:underline">Campaign #{e.campaignId}</Link>}
                    <span>Block {e.blockNumber}</span>
                    {e.timestamp > 0 && <span>{fmtDate(e.timestamp)}</span>}
                    <button onClick={() => { navigator.clipboard?.writeText(e.txHash); toast.toast('info', 'Copied', 'Transaction hash copied to clipboard.') }} className="inline-flex items-center gap-1 font-mono hover:text-primary" title={e.txHash}>{shortHash(e.txHash)} <Copy className="h-3 w-3" /></button>
                  </div>
                </div>
              </div>
            )
          })}
      </div>
    </div>
  )
}
