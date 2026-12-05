import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck, Wallet } from 'lucide-react'
import { useData, readContract } from '../context/DataContext'
import { useWallet } from '../context/WalletContext'
import { useToast } from '../context/ToastContext'
import ConfirmModal from '../components/ConfirmModal'
import { useTx } from '../hooks/useTx'
import { campaignTitle, fmtEth, hasApproved, markApproved, parseTxError, shortHash } from '../lib/utils'
import { EmptyState, NotDeployed, Skeleton } from '../components/ui'

interface Item { campaignId: number; allocationIndex: number; amount: bigint; purposeHash: string; approvalCount: number }

export default function Reviewer() {
  const { campaigns } = useData()
  const wallet = useWallet()
  const toast = useToast()
  const tx = useTx()
  const [items, setItems] = useState<Item[]>([])
  const [reviewerCampaigns, setReviewerCampaigns] = useState<number[]>([])
  const [loading, setLoading] = useState(false)

  const scan = useCallback(async () => {
    const contract = readContract()
    if (!contract || !wallet.address) { setItems([]); setReviewerCampaigns([]); return }
    setLoading(true)
    try {
      const mine: number[] = []
      for (const c of campaigns) {
        if (await contract.isApprovedReviewer(c.id, wallet.address)) mine.push(c.id)
      }
      setReviewerCampaigns(mine)
      const pending: Item[] = []
      for (const id of mine) {
        const allocs = await contract.getAllocations(id)
        for (let i = 0; i < allocs.length; i++) {
          const count = Number(await contract.getAllocationApprovalCount(id, i))
          if (count < 2 && !hasApproved(id, i)) pending.push({ campaignId: id, allocationIndex: i, amount: BigInt(allocs[i].amount), purposeHash: allocs[i].purposeHash, approvalCount: count })
        }
      }
      setItems(pending)
    } catch { setItems([]) } finally { setLoading(false) }
  }, [campaigns, wallet.address])

  useEffect(() => { scan() }, [scan])

  const approve = (item: Item) => {
    tx.ask({ title: 'Approve this allocation?', confirmLabel: 'Approve', lines: [['Campaign', campaignTitle(item.campaignId)], ['Allocation', `#${item.allocationIndex}`], ['Amount', `${fmtEth(item.amount)} ETH`], ['Approvals after yours', `${item.approvalCount + 1}/2`]] }, async () => {
      const c = await wallet.getSignerContract(); if (!c) throw new Error('Wallet not available')
      try {
        const t = await c.approveAllocation(item.campaignId, item.allocationIndex)
        const r = await t.wait()
        markApproved(item.campaignId, item.allocationIndex)
        await scan()
        return { hash: r?.hash || t.hash }
      } catch (e) {
        const msg = parseTxError(e)
        if (/AllocationAlreadyApproved/i.test(msg) || /already approved/i.test(String((e as Error).message))) {
          markApproved(item.campaignId, item.allocationIndex)
          toast.toast('info', 'Already approved', 'You had already approved this allocation — it has been removed from your queue.')
          await scan()
        }
        throw new Error(msg)
      }
    })
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-black tracking-tight text-navy sm:text-4xl">Reviewer dashboard</h1>
      <p className="mt-2 text-slate-500">Allocations waiting for your approval. Two approvals are required before a creator can disburse.</p>
      <NotDeployed />
      {!wallet.hasWallet || !wallet.address ? (
        <div className="mt-8"><EmptyState title="Connect your wallet" body="Reviewer duties are tied to your address. Install MetaMask (or connect the account that was listed as a reviewer) to see your approval queue." /></div>
      ) : loading ? <div className="mt-8 space-y-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
      : reviewerCampaigns.length === 0 ? (
        <div className="mt-8"><EmptyState title="You are not a reviewer anywhere" body="No campaign on this contract lists your connected address as a reviewer. Ask a campaign creator to add your address when they create a campaign." /></div>
      ) : items.length === 0 ? (
        <div className="mt-8"><EmptyState title="All caught up" body={`You review ${reviewerCampaigns.length} campaign(s) and nothing is waiting for your approval right now. Approvals you make are remembered in this browser (the contract has no per-reviewer getter).`} /></div>
      ) : (
        <div className="mt-8 space-y-3">
          <p className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-4 py-2 text-sm font-semibold text-primary"><ShieldCheck className="h-4 w-4" /> Reviewer on campaign(s): {reviewerCampaigns.map(i => `#${i}`).join(', ')}</p>
          {items.map(item => (
            <div key={`${item.campaignId}:${item.allocationIndex}`} className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-100 bg-white p-5 shadow-card">
              <div>
                <Link to={`/campaigns/${item.campaignId}`} className="font-bold text-navy hover:text-primary">{campaignTitle(item.campaignId)}</Link>
                <p className="mt-1 text-sm text-slate-500">Allocation #{item.allocationIndex} · <strong className="text-navy">{fmtEth(item.amount)} ETH</strong> · purpose {shortHash(item.purposeHash)} · approvals {item.approvalCount}/2</p>
              </div>
              <button onClick={() => approve(item)} className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-white hover:bg-primary-dark"><Wallet className="h-4 w-4" /> Approve</button>
            </div>
          ))}
        </div>
      )}
      <ConfirmModal request={tx.request} pending={tx.pending} onConfirm={tx.confirm} onClose={tx.close} />
    </div>
  )
}
