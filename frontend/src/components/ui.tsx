import { motion } from 'framer-motion'
import { AlertTriangle, Loader2 } from 'lucide-react'
import type { Campaign } from '../lib/types'
import { campaignPhase } from '../lib/types'
import { isDeployed } from '../context/DataContext'
import config from '../config/contract.json'

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-2xl bg-slate-200/70 ${className}`} />
}

export function NotDeployed() {
  if (isDeployed) return null
  return (
    <div className="mx-auto my-6 flex max-w-3xl items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="text-sm">
        <p className="font-semibold">Contract not deployed yet</p>
        <p className="mt-0.5 text-amber-800">The DonationTracker contract address is still empty in <code className="rounded bg-amber-100 px-1">src/config/contract.json</code>. Deploy it to the local Hardhat chain ({config.rpcUrl}) and this page will light up with live data.</p>
      </div>
    </div>
  )
}

export function StatusBadge({ campaign }: { campaign: Campaign }) {
  const phase = campaignPhase(campaign)
  const map = {
    active: ['Active', 'bg-emerald-100 text-emerald-700'],
    'goal-reached': ['Goal reached', 'bg-primary-soft text-primary'],
    'ended-missed': ['Ended · goal missed', 'bg-red-100 text-red-700'],
    finalized: ['Finalized', 'bg-slate-200 text-slate-600'],
  } as const
  const [label, cls] = map[phase]
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${cls}`}>{label}</span>
}

export function ProgressBar({ value, goal }: { value: bigint; goal: bigint }) {
  const pct = goal > 0n ? Math.min(100, Number((value * 10000n) / goal) / 100) : 0
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
      <motion.div className="h-full rounded-full bg-primary" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.9, ease: 'easeOut' }} />
    </div>
  )
}

export function Spinner({ label }: { label?: string }) {
  return <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />{label || 'Waiting for confirmation…'}</span>
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 px-6 py-14 text-center">
      <p className="text-lg font-bold text-navy">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">{body}</p>
    </div>
  )
}
