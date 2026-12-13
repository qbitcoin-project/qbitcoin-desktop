import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { AddressAlgo, KeyInspection } from '../../shared/protocol'
import type { SensitiveAccess } from './useSensitiveSession'
import { wallet } from './wallet'

// Cache only the public preview, never an extra copy of the private key. A
// privacy pause preserves the user's algorithm; editing the key invalidates it.
export function useKeyInspection(text: string, enabled: boolean, access: SensitiveAccess) {
  const normalized = text.trim()
  const cached = useRef<KeyInspection | null>(null)
  const failed = useRef(false)
  const [inspection, setInspection] = useState<KeyInspection | null>(null)
  const [keyAlgo, setKeyAlgo] = useState<AddressAlgo | null>(null)
  const [error, setError] = useState<string | null>(null)
  useLayoutEffect(() => {
    cached.current = null
    failed.current = false
    setInspection(null)
    setKeyAlgo(null)
    setError(null)
  }, [normalized, enabled])
  const accept = (result: KeyInspection): AddressAlgo | null => {
    const algo = result.candidates[0] ?? null
    cached.current = result
    setInspection(result)
    setKeyAlgo(algo)
    return algo
  }
  const reject = (reason: unknown): void => {
    failed.current = true
    setError(reason instanceof Error ? reason.message : 'Could not inspect this key.')
  }
  useEffect(() => {
    if (!enabled || !access.active || !normalized || cached.current || failed.current) return
    const ticket = access.controller.ticket()
    let current = true
    const timer = setTimeout(() => {
      if (cached.current || failed.current) return
      void wallet.inspectKey(normalized).then((result) => {
        if (current && !cached.current && access.controller.current(ticket)) accept(result)
      }).catch((reason: unknown) => {
        if (current && !cached.current && access.controller.current(ticket)) reject(reason)
      })
    }, 300)
    return () => { current = false; clearTimeout(timer) }
  }, [normalized, enabled, access.active, access.controller])
  /** Reads the key now instead of waiting for the preview. Null when it cannot be used: the error is already rendered. */
  const resolve = async (): Promise<AddressAlgo | null> => {
    if (cached.current) return keyAlgo
    if (failed.current) return null
    const ticket = access.controller.ticket()
    if (ticket === null) return null
    try {
      const result = await wallet.inspectKey(normalized)
      if (!access.controller.current(ticket)) return null
      let algo: AddressAlgo | null = null
      flushSync(() => { algo = accept(result) })
      return algo
    } catch (reason) {
      if (access.controller.current(ticket)) flushSync(() => reject(reason))
      return null
    }
  }
  return { inspection, keyAlgo, setKeyAlgo, error, resolve }
}
