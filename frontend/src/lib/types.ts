export interface Campaign {
  id: number
  creator: string
  descriptionHash: string
  goalAmount: bigint
  deadline: number
  totalDonated: bigint
  totalAllocated: bigint
  totalDisbursed: bigint
  totalRefunded: bigint
  status: number // 0 Active, 1 Finalized
  exists: boolean
  balance: bigint
}

export interface Donation { donor: string; amount: bigint; timestamp: number; messageHash: string }
export interface Allocation { amount: bigint; purposeHash: string; evidenceHash: string; timestamp: number; approvalCount: number }
export interface Disbursement { recipient: string; amount: bigint; allocationIndex: number; evidenceHash: string; timestamp: number }

export interface ActivityEvent {
  key: string
  type: string
  campaignId: number | null
  txHash: string
  blockNumber: number
  timestamp: number
  text: string
  amount?: bigint
  actor?: string
}

export function campaignPhase(c: Campaign): 'active' | 'goal-reached' | 'ended-missed' | 'finalized' {
  if (c.status === 1) return 'finalized'
  const ended = c.deadline * 1000 <= Date.now()
  if (c.totalDonated >= c.goalAmount) return 'goal-reached'
  if (ended) return 'ended-missed'
  return 'active'
}
