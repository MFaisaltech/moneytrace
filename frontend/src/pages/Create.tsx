import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ethers } from 'ethers'
import { Info, Plus, Trash2 } from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import ConfirmModal from '../components/ConfirmModal'
import { useTx } from '../hooks/useTx'
import { hashText, parseTxError, saveLocalMeta } from '../lib/utils'

const inputCls = 'w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20'

export default function Create() {
  const navigate = useNavigate()
  const wallet = useWallet()
  const { campaigns, refresh } = useData()
  const toast = useToast()
  const tx = useTx()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [goal, setGoal] = useState('')
  const [deadline, setDeadline] = useState('')
  const [reviewers, setReviewers] = useState<string[]>(['', ''])
  const [errors, setErrors] = useState<string[]>([])

  const validate = (): string[] => {
    const errs: string[] = []
    if (!title.trim()) errs.push('Title is required.')
    let g = 0n
    try { g = ethers.parseEther(goal || '0') } catch { errs.push('Goal must be a valid ETH amount.') }
    if (g <= 0n) errs.push('Goal must be greater than 0 ETH.')
    const dl = Math.floor(new Date(deadline).getTime() / 1000)
    if (!deadline || isNaN(dl) || dl <= Math.floor(Date.now() / 1000)) errs.push('Deadline must be in the future.')
    const cleaned = reviewers.map(r => r.trim()).filter(Boolean)
    if (cleaned.length < 2 || cleaned.length > 3) errs.push('Exactly 2 or 3 reviewer addresses are required.')
    cleaned.forEach(r => { if (!ethers.isAddress(r) || r === ethers.ZeroAddress) errs.push(`Invalid reviewer address: ${r || '(empty)'}`) })
    const lower = cleaned.map(r => r.toLowerCase())
    if (new Set(lower).size !== lower.length) errs.push('Reviewer addresses must be unique.')
    if (wallet.address && lower.includes(wallet.address.toLowerCase())) errs.push('Note: you listed yourself as a reviewer — allowed, but independent reviewers are recommended.')
    return errs
  }

  const submit = () => {
    if (!wallet.address) { toast.toast('info', 'Connect your wallet', 'Connect MetaMask on Localhost 31337 to create a campaign.'); return }
    const errs = validate().filter(e => !e.startsWith('Note:'))
    setErrors(validate())
    if (errs.length) return
    const dl = Math.floor(new Date(deadline).getTime() / 1000)
    const cleaned = reviewers.map(r => r.trim()).filter(Boolean)
    const nextId = campaigns.length
    tx.ask({ title: 'Create this campaign?', confirmLabel: 'Create campaign', lines: [['Title', title], ['Goal', `${goal} ETH`], ['Reviewers', String(cleaned.length)], ['Deadline', new Date(dl * 1000).toLocaleString()]] }, async () => {
      const c = await wallet.getSignerContract(); if (!c) throw new Error('Wallet not available')
      try {
        const t = await c.createCampaign(hashText(description || title), ethers.parseEther(goal), dl, cleaned)
        const r = await t.wait()
        saveLocalMeta(nextId, { title: title.trim(), description: description.trim() })
        await refresh()
        setTimeout(() => navigate(`/campaigns/${nextId}`), 400)
        return { hash: r?.hash || t.hash }
      } catch (e) { throw new Error(parseTxError(e)) }
    })
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-black tracking-tight text-navy sm:text-4xl">Start a campaign</h1>
      <p className="mt-2 text-slate-500">Set a goal, a deadline, and the independent reviewers who will guard every release of funds.</p>

      <div className="mt-6 flex items-start gap-3 rounded-2xl bg-primary-soft p-4 text-sm text-navy">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <p><strong>Why 2–3 reviewers are required:</strong> the contract needs at least 2 reviewer approvals to release funds — a campaign with fewer reviewers can never disburse. Reviewers should be people independent of you.</p>
      </div>
      <div className="mt-4 flex items-start gap-3 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
        <p><strong>Honest storage note:</strong> only a SHA-256 hash of your title/description goes on-chain. The readable text is saved in this browser’s local storage and linked to the new campaign ID.</p>
      </div>

      <div className="mt-8 space-y-5 rounded-3xl border border-slate-100 bg-white p-6 shadow-card sm:p-8">
        <div><label className="text-sm font-semibold text-navy">Campaign title</label><input value={title} onChange={e => setTitle(e.target.value)} placeholder="Clean water for Village X" className={`mt-2 ${inputCls}`} /></div>
        <div><label className="text-sm font-semibold text-navy">Description</label><textarea value={description} onChange={e => setDescription(e.target.value)} rows={4} placeholder="What is this for, and how will funds be used?" className={`mt-2 ${inputCls}`} /></div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div><label className="text-sm font-semibold text-navy">Goal (ETH)</label><input value={goal} onChange={e => setGoal(e.target.value)} type="number" min="0" step="0.01" placeholder="5.0" className={`mt-2 ${inputCls}`} /></div>
          <div><label className="text-sm font-semibold text-navy">Deadline</label><input value={deadline} onChange={e => setDeadline(e.target.value)} type="datetime-local" className={`mt-2 ${inputCls}`} /></div>
        </div>
        <div>
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-navy">Reviewers (2–3 addresses)</label>
            {reviewers.length < 3 && <button onClick={() => setReviewers([...reviewers, ''])} className="inline-flex items-center gap-1 text-sm font-semibold text-primary"><Plus className="h-4 w-4" /> Add</button>}
          </div>
          <div className="mt-2 space-y-2">
            {reviewers.map((r, i) => (
              <div key={i} className="flex gap-2">
                <input value={r} onChange={e => setReviewers(reviewers.map((x, j) => j === i ? e.target.value : x))} placeholder={`Reviewer ${i + 1} address 0x…`} className={inputCls} />
                {reviewers.length > 2 && <button aria-label="Remove reviewer" onClick={() => setReviewers(reviewers.filter((_, j) => j !== i))} className="grid w-11 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-400">Use Hardhat dev account addresses for local testing. Addresses must be valid, unique, and non-zero.</p>
        </div>
        {errors.length > 0 && <ul className="space-y-1 rounded-2xl bg-red-50 p-4 text-sm text-red-700">{errors.map((e, i) => <li key={i}>• {e}</li>)}</ul>}
        {!wallet.address && <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">No wallet connected — connect MetaMask to submit. You can still fill in the form.</p>}
        <button onClick={submit} className="w-full rounded-full bg-primary py-3.5 text-sm font-bold text-white hover:bg-primary-dark">Create campaign</button>
      </div>
      <ConfirmModal request={tx.request} pending={tx.pending} onConfirm={tx.confirm} onClose={tx.close} />
    </div>
  )
}
