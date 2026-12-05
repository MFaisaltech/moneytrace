import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { Spinner } from './ui'

export interface ConfirmRequest { title: string; lines: [string, string][]; confirmLabel: string }

interface Props {
  request: ConfirmRequest | null
  pending: boolean
  onConfirm: () => void
  onClose: () => void
}

export default function ConfirmModal({ request, pending, onConfirm, onClose }: Props) {
  return (
    <AnimatePresence>
      {request && (
        <motion.div className="fixed inset-0 z-[90] flex items-end justify-center bg-navy/60 p-4 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={pending ? undefined : onClose}>
          <motion.div onClick={e => e.stopPropagation()} initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 24 }}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-float">
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-bold text-navy">{request.title}</h3>
              <button aria-label="Close" disabled={pending} onClick={onClose} className="text-slate-400 hover:text-navy disabled:opacity-40"><X className="h-5 w-5" /></button>
            </div>
            <dl className="mt-4 space-y-2">
              {request.lines.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <dt className="text-slate-500">{k}</dt><dd className="max-w-[60%] truncate font-semibold text-navy" title={v}>{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-slate-400">You will confirm this in MetaMask. Gas is paid in ETH on the local Hardhat network.</p>
            <div className="mt-5 flex gap-3">
              <button disabled={pending} onClick={onClose} className="flex-1 rounded-full border border-slate-300 py-3 text-sm font-semibold text-navy hover:bg-slate-50 disabled:opacity-40">Cancel</button>
              <button disabled={pending} onClick={onConfirm} className="flex-1 rounded-full bg-primary py-3 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60">
                {pending ? <Spinner /> : request.confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
