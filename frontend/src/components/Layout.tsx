import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, Eye, RefreshCw, ShieldCheck, Wallet } from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { shortAddr } from '../lib/utils'
import config from '../config/contract.json'

const links = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/campaigns', label: 'Campaigns' },
  { to: '/create', label: 'Create' },
  { to: '/reviewer', label: 'Reviewer' },
  { to: '/activity', label: 'Activity' },
]

function WalletButton() {
  const w = useWallet()
  const toast = useToast()
  if (!w.hasWallet) {
    return <button onClick={() => toast.toast('info', 'No wallet detected', 'Install MetaMask, then import a Hardhat dev account (Account #0 from your local node) to interact. Never share private keys.')} className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark"><Wallet className="h-4 w-4" /> Connect wallet</button>
  }
  if (!w.address) {
    return <button disabled={w.connecting} onClick={() => w.connect().catch(e => toast.error('Connect failed', String((e as Error).message || e)))} className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"><Wallet className="h-4 w-4" /> {w.connecting ? 'Connecting…' : 'Connect wallet'}</button>
  }
  return (
    <div className="flex items-center gap-2">
      <span className="hidden rounded-full bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 sm:block">{w.balance ? `${Number(w.balance).toFixed(3)} ETH` : '—'}</span>
      <button onClick={w.disconnect} title="Disconnect (local only)" className="rounded-full bg-navy px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-light">{shortAddr(w.address)}</button>
    </div>
  )
}

export default function Layout() {
  const w = useWallet()
  const { refresh } = useData()
  const location = useLocation()
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="sticky top-0 z-50 border-b border-slate-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-xl font-black tracking-tight text-navy"><span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-white"><Eye className="h-5 w-5" /></span>Fund<span className="text-primary">Me</span></Link>
          <nav className="hidden items-center gap-1 lg:flex">
            {links.map(l => <NavLink key={l.to} to={l.to} className={({ isActive }) => `rounded-full px-3.5 py-2 text-sm font-medium ${isActive ? 'bg-primary-soft text-primary' : 'text-slate-600 hover:text-navy'}`}>{l.label}</NavLink>)}
          </nav>
          <div className="flex items-center gap-2">
            <button onClick={() => refresh()} title="Refresh chain data" className="grid h-10 w-10 place-items-center rounded-full border border-slate-200 text-slate-500 hover:text-primary"><RefreshCw className="h-4 w-4" /></button>
            <WalletButton />
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-4 pb-2 lg:hidden">
          {links.map(l => <NavLink key={l.to} to={l.to} className={({ isActive }) => `whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium ${isActive ? 'bg-primary-soft text-primary' : 'text-slate-600'}`}>{l.label}</NavLink>)}
        </nav>
      </header>

      {w.address && !w.isCorrectNetwork && (
        <div className="bg-amber-400 px-4 py-2.5 text-navy">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-3 text-sm font-medium">
            <span className="inline-flex items-center gap-2"><AlertTriangle className="h-4 w-4" /> Wrong network — you are on chain {w.chainId ?? '?'}, FundMe runs on Localhost ({config.chainId}).</span>
            <button onClick={() => w.switchNetwork()} className="rounded-full bg-navy px-3.5 py-1.5 text-xs font-bold text-white">Switch to Localhost</button>
          </div>
        </div>
      )}

      <main className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div key={location.pathname} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="bg-navy text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-14 sm:px-6 md:grid-cols-3">
          <div>
            <p className="flex items-center gap-2 text-2xl font-black">Fund<span className="text-primary-light">Me</span></p>
            <p className="mt-3 max-w-xs text-sm text-white/60">Transparent Money. Accountable Impact. Every donation, allocation and disbursement is recorded on-chain and publicly auditable.</p>
          </div>
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-white/50">Explore</p>
            <ul className="mt-3 space-y-2 text-sm text-white/75">
              {links.map(l => <li key={l.to}><Link className="hover:text-white" to={l.to}>{l.label}</Link></li>)}
            </ul>
          </div>
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-white/50">How it stays honest</p>
            <ul className="mt-3 space-y-2 text-sm text-white/75">
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-light" /> Funds sit in escrow until 2 independent reviewers approve an allocation.</li>
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-light" /> Missed goals after the deadline can be refunded to donors.</li>
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-light" /> Titles &amp; descriptions are stored as SHA-256 hashes on-chain; text is kept locally in your browser.</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10 py-4 text-center text-xs text-white/40">FundMe · DonationTracker on local Hardhat (chain {config.chainId}) · Contract {config.address ? config.address : 'not deployed yet'}</div>
      </footer>
    </div>
  )
}
