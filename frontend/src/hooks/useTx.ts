import { useCallback, useState } from 'react'
import { useToast } from '../context/ToastContext'
import { useData } from '../context/DataContext'
import { parseTxError } from '../lib/utils'
import type { ConfirmRequest } from '../components/ConfirmModal'

/** Shared write-tx flow: confirm modal -> pending -> toast + refresh. */
export function useTx() {
  const toast = useToast()
  const { refresh } = useData()
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const [pending, setPending] = useState(false)
  const [action, setAction] = useState<(() => Promise<{ hash: string }>) | null>(null)

  const ask = useCallback((req: ConfirmRequest, fn: () => Promise<{ hash: string }>) => {
    setRequest(req)
    setAction(() => fn)
  }, [])

  const confirm = useCallback(async () => {
    if (!action) return
    setPending(true)
    try {
      const { hash } = await action()
      toast.success('Transaction confirmed', `Tx ${hash.slice(0, 10)}…${hash.slice(-4)}`)
      setRequest(null)
      await refresh()
    } catch (e) {
      toast.error('Transaction failed', parseTxError(e))
    } finally { setPending(false) }
  }, [action, refresh, toast])

  const close = useCallback(() => { if (!pending) setRequest(null) }, [pending])

  return { request, pending, ask, confirm, close }
}
