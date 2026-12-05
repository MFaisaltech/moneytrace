import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Clock, User } from 'lucide-react'
import type { Campaign } from '../lib/types'
import { campaignTitle, countdown, fmtEth, shortAddr } from '../lib/utils'
import { ProgressBar, StatusBadge } from './ui'

export default function CampaignCard({ campaign, index = 0 }: { campaign: Campaign; index?: number }) {
  const pct = campaign.goalAmount > 0n ? Math.min(100, Number((campaign.totalDonated * 10000n) / campaign.goalAmount) / 100) : 0
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.07, duration: 0.4 }} whileHover={{ y: -6 }}
      className="flex flex-col rounded-3xl border border-slate-100 bg-white p-6 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <Link to={`/campaigns/${campaign.id}`} className="text-lg font-bold leading-snug text-navy hover:text-primary">{campaignTitle(campaign.id)}</Link>
        <StatusBadge campaign={campaign} />
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500"><User className="h-3.5 w-3.5" /> {shortAddr(campaign.creator)}</p>
      <div className="mt-5"><ProgressBar value={campaign.totalDonated} goal={campaign.goalAmount} /></div>
      <div className="mt-3 flex items-baseline justify-between">
        <p className="text-sm"><span className="text-base font-extrabold text-navy">{fmtEth(campaign.totalDonated)} ETH</span> <span className="text-slate-500">raised of {fmtEth(campaign.goalAmount)} ETH</span></p>
        <p className="text-sm font-bold text-primary">{pct.toFixed(0)}%</p>
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500"><Clock className="h-3.5 w-3.5" /> {countdown(campaign.deadline)}</span>
        <Link to={`/campaigns/${campaign.id}`} className="rounded-full bg-navy px-4 py-2 text-xs font-semibold text-white hover:bg-primary">View campaign</Link>
      </div>
    </motion.div>
  )
}
