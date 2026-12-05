import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, CheckCircle2, HandCoins, Lock, PlusCircle, ShieldCheck, TrendingUp, Vault } from 'lucide-react'
import { useData } from '../context/DataContext'
import { fmtEth } from '../lib/utils'
import CampaignCard from '../components/CampaignCard'
import { NotDeployed, Skeleton } from '../components/ui'

const steps = [
  { icon: HandCoins, title: '1 · Donate', body: 'Support a campaign with ETH. Your donation is locked in the contract escrow — not sent to anyone’s wallet.' },
  { icon: ShieldCheck, title: '2 · Reviewers approve', body: 'The creator proposes how funds will be used. Two independent reviewers must approve before anything moves.' },
  { icon: TrendingUp, title: '3 · Funds released', body: 'Only approved allocations can be disbursed, and every release is a public, permanent on-chain record.' },
]

export default function Landing() {
  const { campaigns, totals, loading } = useData()
  const reduce = useReducedMotion()
  const featured = [...campaigns].sort((a, b) => (b.totalDonated > a.totalDonated ? 1 : -1)).slice(0, 3)
  const float = reduce ? {} : { animate: { y: [0, -10, 0] }, transition: { duration: 5, repeat: Infinity, ease: 'easeInOut' as const } }

  const stats = [
    { label: 'Campaigns', value: String(campaigns.length), icon: PlusCircle },
    { label: 'Total donated', value: `${fmtEth(totals.donated)} ETH`, icon: HandCoins },
    { label: 'Disbursed', value: `${fmtEth(totals.disbursed)} ETH`, icon: TrendingUp },
    { label: 'In escrow', value: `${fmtEth(totals.escrow)} ETH`, icon: Vault },
  ]

  return (
    <div>
      {/* HERO — deep navy void */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div className="mx-auto max-w-7xl px-4 pb-24 pt-16 sm:px-6 lg:pt-24">
          <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-primary-light"><Lock className="h-3.5 w-3.5" /> On-chain escrow · Fully auditable</motion.p>
          <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="mt-6 max-w-4xl text-5xl font-black leading-[1.02] tracking-tight sm:text-7xl">
            Transparent Money.<br /><span className="text-primary-light">Accountable Impact.</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }} className="mt-6 max-w-2xl text-lg text-white/70">
            FundMe is crowdfunding with receipts. Donations wait in escrow, independent reviewers approve every allocation, and each disbursement is published on-chain — forever.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.24 }} className="mt-9 flex flex-wrap gap-3">
            <Link to="/campaigns" className="inline-flex items-center gap-2 rounded-full bg-primary px-7 py-3.5 text-sm font-bold text-white shadow-float hover:bg-primary-dark">Explore campaigns <ArrowRight className="h-4 w-4" /></Link>
            <Link to="/create" className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-sm font-bold text-navy hover:bg-slate-100">Start a campaign</Link>
          </motion.div>

          {/* Floating stat cards */}
          <div className="mt-16 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {stats.map((s, i) => (
              <motion.div key={s.label} {...(i % 2 === 0 ? float : {})} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.08 }}
                className="rounded-3xl bg-white p-5 text-navy shadow-float">
                <s.icon className="h-6 w-6 text-primary" />
                <p className="mt-3 text-2xl font-black">{loading ? '…' : s.value}</p>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{s.label}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      <NotDeployed />

      {/* HOW IT WORKS */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <h2 className="text-3xl font-black tracking-tight text-navy sm:text-4xl">How it works</h2>
        <p className="mt-3 max-w-xl text-slate-500">Three steps between a donation and real-world impact — each one enforced by the smart contract, not by trust.</p>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {steps.map((s, i) => (
            <motion.div key={s.title} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.1 }} whileHover={{ y: -6 }} className="rounded-3xl border border-slate-100 bg-white p-7 shadow-card">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary-soft text-primary"><s.icon className="h-6 w-6" /></span>
              <h3 className="mt-4 text-lg font-bold text-navy">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">{s.body}</p>
            </motion.div>
          ))}
        </div>
        <div className="mt-8 flex items-start gap-3 rounded-2xl bg-primary-soft p-4 text-sm text-navy">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <p><strong>Radical transparency, honest limits:</strong> campaign titles and descriptions are stored on-chain only as SHA-256 hashes. The readable text is saved in your browser’s local storage when you create a campaign — explorers show it when known, and the hash everywhere else.</p>
        </div>
      </section>

      {/* FEATURED */}
      <section className="bg-slate-50 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-3xl font-black tracking-tight text-navy sm:text-4xl">Featured campaigns</h2>
            <Link to="/campaigns" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">View all <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {loading ? <><Skeleton className="h-56" /><Skeleton className="h-56" /><Skeleton className="h-56" /></>
              : featured.length ? featured.map((c, i) => <CampaignCard key={c.id} campaign={c} index={i} />)
              : <p className="text-sm text-slate-500">No campaigns on-chain yet. <Link className="font-semibold text-primary" to="/create">Create the first one →</Link></p>}
          </div>
        </div>
      </section>
    </div>
  )
}
