import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { ethers } from 'ethers'
import config from '../config/contract.json'

declare global { interface Window { ethereum?: ethers.Eip1193Provider & { on?: (e: string, f: (...a: unknown[]) => void) => void; removeListener?: (e: string, f: (...a: unknown[]) => void) => void } } }

interface WalletCtx {
  address: string | null
  balance: string | null
  chainId: number | null
  hasWallet: boolean
  connecting: boolean
  isCorrectNetwork: boolean
  connect: () => Promise<void>
  disconnect: () => void
  switchNetwork: () => Promise<void>
  getSignerContract: () => Promise<ethers.Contract | null>
}
const Ctx = createContext<WalletCtx | null>(null)
export const useWallet = () => { const c = useContext(Ctx); if (!c) throw new Error('useWallet outside provider'); return c }

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null)
  const [balance, setBalance] = useState<string | null>(null)
  const [chainId, setChainId] = useState<number | null>(null)
  const [connecting, setConnecting] = useState(false)
  const hasWallet = typeof window !== 'undefined' && !!window.ethereum

  const refresh = useCallback(async () => {
    if (!window.ethereum) return
    try {
      const provider = new ethers.BrowserProvider(window.ethereum)
      const net = await provider.getNetwork()
      setChainId(Number(net.chainId))
      const accounts = await provider.listAccounts()
      if (accounts.length) {
        const a = accounts[0].address
        setAddress(a)
        const bal = await provider.getBalance(a)
        setBalance(ethers.formatEther(bal))
      } else { setAddress(null); setBalance(null) }
    } catch { /* wallet locked etc. */ }
  }, [])

  useEffect(() => {
    refresh()
    if (window.ethereum?.on) {
      const h = () => refresh()
      window.ethereum.on('accountsChanged', h)
      window.ethereum.on('chainChanged', h)
      return () => { window.ethereum?.removeListener?.('accountsChanged', h); window.ethereum?.removeListener?.('chainChanged', h) }
    }
  }, [refresh])

  const connect = useCallback(async () => {
    if (!window.ethereum) return
    setConnecting(true)
    try {
      const provider = new ethers.BrowserProvider(window.ethereum)
      await provider.send('eth_requestAccounts', [])
      await refresh()
    } finally { setConnecting(false) }
  }, [refresh])

  const disconnect = useCallback(() => { setAddress(null); setBalance(null) }, [])

  const switchNetwork = useCallback(async () => {
    if (!window.ethereum) return
    const hex = '0x' + config.chainId.toString(16)
    try {
      await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] })
    } catch (e) {
      const err = e as { code?: number }
      if (err.code === 4902 || /Unrecognized chain/i.test(String((e as Error).message))) {
        await window.ethereum.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, chainName: 'Hardhat Localhost', rpcUrls: [config.rpcUrl], nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 } }] })
      } else throw e
    }
    await refresh()
  }, [refresh])

  const getSignerContract = useCallback(async () => {
    if (!window.ethereum || !config.address) return null
    const provider = new ethers.BrowserProvider(window.ethereum)
    const signer = await provider.getSigner()
    return new ethers.Contract(config.address, config.abi as ethers.InterfaceAbi, signer)
  }, [])

  return (
    <Ctx.Provider value={{ address, balance, chainId, hasWallet, connecting, isCorrectNetwork: chainId === config.chainId, connect, disconnect, switchNetwork, getSignerContract }}>
      {children}
    </Ctx.Provider>
  )
}
