import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ethers } from 'ethers'
import { ArrowLeft, BadgeCheck, Flag, HandCoins, Landmark, RotateCcw, ShieldCheck } from 'lucide-react'
import { useData, readContract } from '../context/DataContext'
import { useWallet } from '../context/WalletContext'
import { useToast } from '../context/ToastContext'
import { useTx } from '../hooks/useTx'
import ConfirmModal from '../components/ConfirmModal'
import { EmptyState, NotDeployed, ProgressBar, Skeleton, StatusBadge } from '../components/ui'
import type { Allocation, Disbursement, Donation } from '../lib/types'
import { campaignPhase } from '../lib/types'
import { countdown, fmtDate, fmtEth, getLocalMeta, hashText, parseTxError, shortAddr, shortHash, ZERO_HASH } from '../lib/utils'

const inputCls = 'w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20'
const btnCls = 'w-full rounded-full bg-primary py-3 text-sm font-bold text-white hover:bg-primary-dark disabled:opacity-50'

export default function CampaignDetail() {
  const { id } = useParams()
  const cid = Number(id)
  const { campaigns, loading, getCampaignDetail } = useData()
  const wallet = useWallet()
  const toast = useToast()
  const tx = useTx()
  const campaign = campaigns.find(c => c.id === cid)
  const meta = getLocalMeta(cid)

  const [donations, setDonations] = useState<Donation[]>([])
  const [allocations, setAllocations] = useState<Allocation[]>([])
  const [disbursements, setDisbursements] = useState<Disbursement[]>([])
  const [detailLoading, setDetailLoading] = useState(true)
  const [isReviewer, setIsReviewer] = useState(false)

  const [donateAmt, setDonateAmt] = useState('')
  const [donateMsg, setDonateMsg] = useState('')
  const [allocAmt, setAllocAmt] = useState('')
  const [allocPurpose, setAllocPurpose] = useState('')
  const [allocEvidence, setAllocEvidence] = useState('')
  const [disbAlloc, setDisbAlloc] = useState('0')
  const [disbRecipient, setDisbRecipient] = useState('')
  const [disbAmt, setDisbAmt] = useState('')
  const [disbEvidence, setDisbEvidence] = useState('')

  const loadDetail = useCallback(async () => {
    setDetailLoading(true)
    try { const d = await getCampaignDetail(cid); if (d) { setDonations(d.donations); setAllocations(d.allocations); setDisbursements(d.disbursements) } } catch { /* keep empty */ }
    finally { setDetailLoading(false) }
  }, [cid, getCampaignDetail])

  useEffect(() => { loadDetail() }, [loadDetail, campaigns.length])
  useEffect(() => {
    const c = readContract()
    if (c && wallet.address) c.isApprovedReviewer(cid, wallet.address).then(setIsReviewer).catch(() => setIsReviewer(false))
    else setIsReviewer(false)
  }, [cid, wallet.address])

  const me = wallet.address?.toLowerCase()
  const isCreator = !!campaign && !!me && campaign.creator.toLowerCase() === me
  const phase = campaign ? campaignPhase(campaign) : 'active'
  const myDonated = useMemo(() => donations.filter(d => me && d.donor.toLowerCase() === me).reduce((s, d) => s + d.amount, 0n), [donations, me])
  // Refund eligibility is inferred (no on-chain per-donor getter): deadline passed, goal missed, I donated.
  // If I already claimed, the refund tx reverts and the error is surfaced gracefully.
  const refundEligible = !!campaign && phase === 'ended-missed' && myDonated > 0n

  if (loading) return <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6"><Skeleton className="h-64" /></div>
  if (!campaign) return <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6"><NotDeployed /><EmptyState title={`Campaign #${cid} not found`} body="This campaign does not exist on the connected contract. It may not have been created yet." /><Link to="/campaigns" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-primary"><ArrowLeft className="h-4 w-4" /> Back to campaigns</Link></div>

  const needWallet = () => { if (!wallet.address) { toast.toast('info', 'Connect your wallet', 'Connect MetaMask (on the Localhost 31337 network) to perform this action.'); return true } return false }

  const doDonate = () => {
    if (needWallet()) return
    let value: bigint
    try { value = ethers.parseEther(donateAmt || '0') } catch { toast.error('Invalid amount', 'Enter a valid ETH amount.'); return }
    if (value <= 0n) { toast.error('Invalid amount', 'Donation must be greater than 0.'); return }
    tx.ask({ title: 'Confirm donation', confirmLabel: 'Donate', lines: [['Campaign', `#${cid}`], ['Amount', `${donateAmt} ETH`], ['Message', donateMsg || '(none — hash only)']] }, async () => {
      const c = await wallet.getSignerContract(); if (!c) throw new Error('Wallet not available')
      const t = await c.donate(cid, hashText(donateMsg), { value })
      const r = await t.wait(); await loadDetail(); return { hash: r?.hash || t.hash }
    })
  }
  const doAllocate = () => {
    if (needWallet()) return
    let amount: bigint
    try { amount = ethers.parseEther(allocAmt || '0') } catch { toast.error('Invalid amount', 'Enter a valid ETH amount.'); return }
    tx.ask({ title: 'Confirm allocation', confirmLabel: 'Allocate', lines: [['Amount', `${allocAmt} ETH`], ['Purpose', allocPurpose || '(hash only)']] }, async () => {
      const c = await wallet.getSignerContract(); if (!c) throw new Error('Wallet not available')
      const t = await c.allocate(cid, amount, hashText(allocPurpose), hashText(allocEvidence))
      const r = await t.wait(); await loadDetail(); return { hash: r?.hash || t.hash }
    })
  }
  const doDisburse = () => {
    if (needWallet()) return
    if (!ethers.isAddress(disbRecipient)) { toast.error('Invalid recipient', 'Enter a valid recipient address.'); return }
    let amount: bigint
    try { amount = ethers.parseEther(disbAmt || '0') } catch { toast.error('Invalid amount', 'Enter a valid ETH amount.'); return }
    tx.ask({ title: 'Confirm disbursement', confirmLabel: 'Disburse', lines: [['Allocation', `#${disbAlloc}`], ['Recipient', shortAddr(disbRecipient)], ['Amount', `${disbAmt} ETH`]] }, async () => {
      const c = await wallet.getSignerContract(); if (!c) throw new Error('Wallet not available')
      const t = await c.disburse(cid, disbRecipient, amount, Number(disbAlloc), hashText(disbEvidence))
      const r = await t.wait(); await loadDetail(); return { hash: r?.hash || t.hash }
    })
  }
  const doFinalize = () => {
    if (needWallet()) return
    tx.ask({ title: 'Finalize campaign?', confirmLabel: 'Finalize', lines: [['Campaign', `#${cid}`], ['Effect', 'No further donations or disbursements']] }, async () => {
      const c = await wallet.getSignerContract(); if (!c) throw new Error('Wallet not available')
      const t = await c.finalizeCampaign(cid); const r = await t.wait(); return { hash: r?.hash || t.hash }
    })
  }
  const doRefund = async () => {
    if (needWallet()) return
    tx.ask({ title: 'Claim your refund?', confirmLabel: 'Claim refund', lines: [['Campaign', `#${cid}`], ['Your contributions', `${fmtEth(myDonated)} ETH`]] }, async () => {
      const c = await wallet.getSignerContract(); if (!c) throw new Error('Wallet not available')
      try { const t = await c.refund(cid); const r = await t.wait(); await loadDetail(); return { hash: r?.hash || t.hash } }
      catch (e) { throw new Error(parseTxError(e) + ' — you may have already claimed, or refunds are not open for this campaign.') }
    })
  }

  const stats = [
    ['Raised', `${fmtEth(campaign.totalDonated)} ETH`], ['Goal', `${fmtEth(campaign.goalAmount)} ETH`],
    ['Allocated', `${fmtEth(campaign.totalAllocated)} ETH`], ['Disbursed', `${fmtEth(campaign.totalDisbursed)} ETH`],
    ['Refunded', `${fmtEth(campaign.totalRefunded)} ETH`], ['Escrow balance', `${fmtEth(campaign.balance)} ETH`],
  ]

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link to="/campaigns" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-primary"><ArrowLeft className="h-4 w-4" /> All campaigns</Link>
      <NotDeployed />
      <div className="mt-5 rounded-3xl bg-navy p-7 text-white shadow-float sm:p-9">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{meta?.title || `Campaign #${cid}`}</h1>
            <p className="mt-2 text-sm text-white/60">Created by {campaign.creator} · Deadline {fmtDate(campaign.deadline)} · <span className="font-semibold text-white">{countdown(campaign.deadline)}</span></p>
          </div>
          <StatusBadge campaign={campaign} />
        </div>
        <div className="mt-7 rounded-2xl bg-white/10 p-1"><ProgressBar value={campaign.totalDonated} goal={campaign.goalAmount} /></div>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {stats.map(([k, v]) => <div key={k} className="rounded-2xl bg-white p-4 text-navy"><p className="text-base font-extrabold">{v}</p><p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{k}</p></div>)}
        </div>
      </div>

      <div className="mt-6 rounded-3xl border border-slate-100 bg-white p-6 shadow-card">
        <h2 className="font-bold text-navy">About this campaign</h2>
        {meta?.description ? <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{meta.description}</p>
          : <p className="mt-2 text-sm text-slate-500">The full description text is not stored in this browser. On-chain, this campaign is identified by its description hash:</p>}
        <p className="mt-3 break-all rounded-xl bg-slate-50 px-3 py-2 font-mono text-xs text-slate-500">descriptionHash: {campaign.descriptionHash}</p>
        <p className="mt-2 text-xs text-slate-400">Note: FundMe stores only SHA-256 hashes on-chain. Titles &amp; descriptions are kept in the creator’s browser local storage and shown when known.</p>
        {isReviewer && <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary-soft px-4 py-2 text-sm font-semibold text-primary"><ShieldCheck className="h-4 w-4" /> You are a reviewer on this campaign — <Link to="/reviewer" className="underline">open the Reviewer dashboard</Link></p>}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-3xl border border-slate-100 bg-white p-6 shadow-card">
            <h2 className="flex items-center gap-2 font-bold text-navy"><HandCoins className="h-5 w-5 text-primary" /> Donations ({donations.length})</h2>
            {detailLoading ? <Skeleton className="mt-4 h-28" /> : donations.length === 0 ? <p className="mt-3 text-sm text-slate-500">No donations yet.</p> : (
              <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="text-xs uppercase text-slate-400"><th className="py-2">Donor</th><th>Amount</th><th>When</th><th>Message hash</th></tr></thead>
                <tbody>{[...donations].reverse().map((d, i) => <tr key={i} className="border-t border-slate-100"><td className="py-2.5 font-mono text-xs">{shortAddr(d.donor)}</td><td className="font-semibold">{fmtEth(d.amount)} ETH</td><td className="text-slate-500">{fmtDate(d.timestamp)}</td><td className="font-mono text-xs text-slate-400">{d.messageHash === ZERO_HASH ? '—' : shortHash(d.messageHash)}</td></tr>)}</tbody></table></div>)}
          </section>

          <section className="rounded-3xl border border-slate-100 bg-white p-6 shadow-card">
            <h2 className="flex items-center gap-2 font-bold text-navy"><Flag className="h-5 w-5 text-primary" /> Allocations ({allocations.length})</h2>
            {detailLoading ? <Skeleton className="mt-4 h-28" /> : allocations.length === 0 ? <p className="mt-3 text-sm text-slate-500">No allocations proposed yet.</p> : (
              <div className="mt-4 space-y-3">{allocations.map((a, i) => (
                <div key={i} className="rounded-2xl bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-navy">#{i} · {fmtEth(a.amount)} ETH</p>
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${a.approvalCount >= 2 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}><BadgeCheck className="h-3.5 w-3.5" /> Approvals {a.approvalCount}/2 {a.approvalCount >= 2 ? '· Ready to disburse' : '· Pending'}</span>
                  </div>
                  <p className="mt-2 font-mono text-xs text-slate-400">purpose: {shortHash(a.purposeHash)} · evidence: {a.evidenceHash === ZERO_HASH ? '—' : shortHash(a.evidenceHash)} · {fmtDate(a.timestamp)}</p>
                </div>))}</div>)}
          </section>

          <section className="rounded-3xl border border-slate-100 bg-white p-6 shadow-card">
            <h2 className="flex items-center gap-2 font-bold text-navy"><Landmark className="h-5 w-5 text-primary" /> Disbursements ({disbursements.length})</h2>
            {detailLoading ? <Skeleton className="mt-4 h-28" /> : disbursements.length === 0 ? <p className="mt-3 text-sm text-slate-500">No funds disbursed yet.</p> : (
              <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="text-xs uppercase text-slate-400"><th className="py-2">Recipient</th><th>Amount</th><th>Allocation</th><th>When</th></tr></thead>
                <tbody>{[...disbursements].reverse().map((d, i) => <tr key={i} className="border-t border-slate-100"><td className="py-2.5 font-mono text-xs">{shortAddr(d.recipient)}</td><td className="font-semibold">{fmtEth(d.amount)} ETH</td><td>#{d.allocationIndex}</td><td className="text-slate-500">{fmtDate(d.timestamp)}</td></tr>)}</tbody></table></div>)}
          </section>
        </div>

        <div className="space-y-6">
          {campaign.status === 0 && phase !== 'ended-missed' && (
            <section className="rounded-3xl border border-slate-100 bg-white p-6 shadow-card">
              <h3 className="font-bold text-navy">Donate</h3>
              <div className="mt-4 space-y-3">
                <input value={donateAmt} onChange={e => setDonateAmt(e.target.value)} type="number" min="0" step="0.01" placeholder="Amount in ETH" className={inputCls} />
                <input value={donateMsg} onChange={e => setDonateMsg(e.target.value)} placeholder="Optional message (stored as hash)" className={inputCls} />
                <button onClick={doDonate} className={btnCls}>Donate ETH</button>
              </div>
            </section>
          )}

          {refundEligible && (
            <section className="rounded-3xl border border-red-100 bg-red-50 p-6">
              <h3 className="flex items-center gap-2 font-bold text-red-800"><RotateCcw className="h-5 w-5" /> Refund available</h3>
              <p className="mt-2 text-sm text-red-700">The deadline passed and the goal was missed. You contributed {fmtEth(myDonated)} ETH — claim it back. (Eligibility is inferred from the donations list; if you already claimed, the contract will reject the transaction and we’ll show its reason.)</p>
              <button onClick={doRefund} className="mt-4 w-full rounded-full bg-red-600 py-3 text-sm font-bold text-white hover:bg-red-700">Claim refund</button>
            </section>
          )}

          {isCreator && campaign.status === 0 && (
            <section className="rounded-3xl border border-slate-100 bg-white p-6 shadow-card">
              <h3 className="font-bold text-navy">Creator panel</h3>
              <div className="mt-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Allocate funds</p>
                <input value={allocAmt} onChange={e => setAllocAmt(e.target.value)} type="number" min="0" step="0.01" placeholder="Amount in ETH" className={inputCls} />
                <input value={allocPurpose} onChange={e => setAllocPurpose(e.target.value)} placeholder="Purpose (stored as hash)" className={inputCls} />
                <input value={allocEvidence} onChange={e => setAllocEvidence(e.target.value)} placeholder="Evidence note (optional, hash)" className={inputCls} />
                <button onClick={doAllocate} className={btnCls}>Propose allocation</button>
              </div>
              <div className="mt-6 space-y-3 border-t border-slate-100 pt-5">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Disburse (needs 2 approvals + goal reached or deadline passed)</p>
                <select value={disbAlloc} onChange={e => setDisbAlloc(e.target.value)} className={inputCls}>
                  {allocations.map((a, i) => <option key={i} value={i}>Allocation #{i} — {fmtEth(a.amount)} ETH · {a.approvalCount}/2 approvals</option>)}
                  {allocations.length === 0 && <option value="0">No allocations yet</option>}
                </select>
                <input value={disbRecipient} onChange={e => setDisbRecipient(e.target.value)} placeholder="Recipient address 0x…" className={inputCls} />
                <input value={disbAmt} onChange={e => setDisbAmt(e.target.value)} type="number" min="0" step="0.01" placeholder="Amount in ETH" className={inputCls} />
                <input value={disbEvidence} onChange={e => setDisbEvidence(e.target.value)} placeholder="Evidence note (optional, hash)" className={inputCls} />
                <button onClick={doDisburse} className={btnCls}>Disburse funds</button>
              </div>
              <button onClick={doFinalize} className="mt-6 w-full rounded-full border border-navy py-3 text-sm font-bold text-navy hover:bg-slate-50">Finalize campaign</button>
            </section>
          )}
          {isCreator && campaign.status === 1 && <p className="rounded-2xl bg-slate-100 p-4 text-sm text-slate-600">This campaign is finalized. The creator panel is closed.</p>}
        </div>
      </div>
      <ConfirmModal request={tx.request} pending={tx.pending} onConfirm={tx.confirm} onClose={tx.close} />
    </div>
  )
}
