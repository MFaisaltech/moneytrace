import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, XCircle, Info, X } from 'lucide-react'

interface Toast { id: number; kind: 'success' | 'error' | 'info'; title: string; body?: string }
interface Ctx { toast: (kind: Toast['kind'], title: string, body?: string) => void; success: (t: string, b?: string) => void; error: (t: string, b?: string) => void }
const ToastCtx = createContext<Ctx>({ toast: () => {}, success: () => {}, error: () => {} })
export const useToast = () => useContext(ToastCtx)

let seq = 1
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((kind: Toast['kind'], title: string, body?: string) => {
    const id = seq++
    setToasts(t => [...t.slice(-3), { id, kind, title, body }])
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 6000)
  }, [])
  const value: Ctx = { toast: push, success: (t, b) => push('success', t, b), error: (t, b) => push('error', t, b) }
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex w-[min(92vw,380px)] flex-col gap-2">
        <AnimatePresence>
          {toasts.map(t => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40 }}
              className="flex items-start gap-3 rounded-2xl bg-navy p-4 text-white shadow-float">
              {t.kind === 'success' ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" /> : t.kind === 'error' ? <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" /> : <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary-light" />}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{t.title}</p>
                {t.body && <p className="mt-0.5 break-words text-xs text-white/70">{t.body}</p>}
              </div>
              <button aria-label="Dismiss" onClick={() => setToasts(x => x.filter(y => y.id !== t.id))} className="text-white/50 hover:text-white"><X className="h-4 w-4" /></button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  )
}
