import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ethers } from 'ethers'
import config from '../config/contract.json'
import type { ActivityEvent, Allocation, Campaign, Disbursement, Donation } from '../lib/types'
import { campaignTitle, shortAddr } from '../lib/utils'

export const isDeployed = !!config.address

export function readContract(): ethers.Contract | null {
  if (!config.address) return null
  const provider = new ethers.JsonRpcProvider(config.rpcUrl)
  return new ethers.Contract(config.address, config.abi as ethers.InterfaceAbi, provider)
}

interface DataCtx {
  campaigns: Campaign[]
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  getCampaignDetail: (id: number) => Promise<{ donations: Donation[]; allocations: Allocation[]; disbursements: Disbursement[] } | null>
  fetchActivity: () => Promise<ActivityEvent[]>
  totals: { donated: bigint; disbursed: bigint; allocated: bigint; refunded: bigint; escrow: bigint }
}
const Ctx = createContext<DataCtx | null>(null)
export const useData = () => { const c = useContext(Ctx); if (!c) throw new Error('useData outside provider'); return c }

const MAX_PROBE = 50

export function DataProvider({ children }: { children: ReactNode }) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const contractRef = useRef<ethers.Contract | null>(readContract())

  const refresh = useCallback(async () => {
    const contract = contractRef.current
    if (!contract) { setLoading(false); return }
    try {
      const list: Campaign[] = []
      for (let i = 0; i < MAX_PROBE; i++) {
        const r = await contract.getCampaign(i)
        if (!r.exists) break
        let balance = 0n
        try { balance = await contract.getCampaignBalance(i) } catch { /* ignore */ }
        list.push({
          id: i, creator: r.creator, descriptionHash: r.descriptionHash,
          goalAmount: BigInt(r.goalAmount), deadline: Number(r.deadline),
          totalDonated: BigInt(r.totalDonated), totalAllocated: BigInt(r.totalAllocated),
          totalDisbursed: BigInt(r.totalDisbursed), totalRefunded: BigInt(r.totalRefunded),
          status: Number(r.status), exists: true, balance: BigInt(balance),
        })
      }
      setCampaigns(list)
      setError(null)
    } catch {
      setError('Could not reach the local chain at ' + config.rpcUrl + '. Is Hardhat running?')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => {
    refresh()
    const t = setInterval(refresh, 15000)
    return () => clearInterval(t)
  }, [refresh])

  const getCampaignDetail = useCallback(async (id: number) => {
    const contract = contractRef.current
    if (!contract) return null
    const [dons, allocs, disbs] = await Promise.all([contract.getDonations(id), contract.getAllocations(id), contract.getDisbursements(id)])
    const allocations: Allocation[] = []
    for (let i = 0; i < allocs.length; i++) {
      let count = 0
      try { count = Number(await contract.getAllocationApprovalCount(id, i)) } catch { /* ignore */ }
      allocations.push({ amount: BigInt(allocs[i].amount), purposeHash: allocs[i].purposeHash, evidenceHash: allocs[i].evidenceHash, timestamp: Number(allocs[i].timestamp), approvalCount: count })
    }
    return {
      donations: (dons as unknown[]).map(d => { const x = d as Record<string, unknown>; return { donor: String(x.donor), amount: BigInt(x.amount as bigint), timestamp: Number(x.timestamp), messageHash: String(x.messageHash) } }),
      allocations,
      disbursements: (disbs as unknown[]).map(d => { const x = d as Record<string, unknown>; return { recipient: String(x.recipient), amount: BigInt(x.amount as bigint), allocationIndex: Number(x.allocationIndex), evidenceHash: String(x.evidenceHash), timestamp: Number(x.timestamp) } }),
    }
  }, [])

  const fetchActivity = useCallback(async (): Promise<ActivityEvent[]> => {
    const contract = contractRef.current
    if (!contract) return []
    const provider = contract.runner as ethers.JsonRpcProvider
    const events = await contract.queryFilter('*', 0, 'latest')
    const out: ActivityEvent[] = []
    const blockTs = new Map<number, number>()
    for (const ev of events) {
      const log = ev as ethers.EventLog
      if (!log.args) continue
      if (!blockTs.has(log.blockNumber)) {
        try { const b = await provider.getBlock(log.blockNumber); blockTs.set(log.blockNumber, b ? b.timestamp : 0) } catch { blockTs.set(log.blockNumber, 0) }
      }
      const ts = blockTs.get(log.blockNumber) || 0
      const name = log.eventName || 'Event'
      const cid = log.args.campaignId !== undefined ? Number(log.args.campaignId) : null
      const title = cid !== null ? campaignTitle(cid) : ''
      let text = name
      let amount: bigint | undefined
      let actor: string | undefined
      try {
        switch (name) {
          case 'CampaignCreated': amount = BigInt(log.args.goalAmount); actor = String(log.args.creator); text = `${shortAddr(actor)} created ${title} with a goal of ${ethers.formatEther(amount)} ETH`; break
          case 'DonationReceived': amount = BigInt(log.args.amount); actor = String(log.args.donor); text = `${shortAddr(actor)} donated ${ethers.formatEther(amount)} ETH to ${title}`; break
          case 'FundsAllocated': amount = BigInt(log.args.amount); text = `${ethers.formatEther(amount)} ETH allocated in ${title}`; break
          case 'AllocationApproved': actor = String(log.args.reviewer); text = `Reviewer ${shortAddr(actor)} approved allocation #${Number(log.args.allocationIndex)} in ${title}`; break
          case 'FundsDisbursed': amount = BigInt(log.args.amount); actor = String(log.args.recipient); text = `${ethers.formatEther(amount)} ETH disbursed to ${shortAddr(actor)} from ${title}`; break
          case 'CampaignFinalized': text = `${title} was finalized`; break
          case 'DonationRefunded': amount = BigInt(log.args.amount); actor = String(log.args.donor); text = `${shortAddr(actor)} was refunded ${ethers.formatEther(amount)} ETH from ${title}`; break
        }
      } catch { /* keep generic text */ }
      out.push({ key: `${log.transactionHash}-${log.index}`, type: name, campaignId: cid, txHash: log.transactionHash, blockNumber: log.blockNumber, timestamp: ts, text, amount, actor })
    }
    return out.sort((a, b) => b.blockNumber - a.blockNumber || b.timestamp - a.timestamp)
  }, [])

  const totals = useMemo(() => campaigns.reduce((acc, c) => ({
    donated: acc.donated + c.totalDonated, disbursed: acc.disbursed + c.totalDisbursed,
    allocated: acc.allocated + c.totalAllocated, refunded: acc.refunded + c.totalRefunded, escrow: acc.escrow + c.balance,
  }), { donated: 0n, disbursed: 0n, allocated: 0n, refunded: 0n, escrow: 0n }), [campaigns])

  return <Ctx.Provider value={{ campaigns, loading, error, refresh, getCampaignDetail, fetchActivity, totals }}>{children}</Ctx.Provider>
}
