import { useEffect, useState } from 'react'
import type { StakingInfo } from '../../shared/staking'
import { wallet } from './wallet'

// A brand value, so one answer serves the whole session.
let known: boolean | null = null

export function rememberStakingInfo(info: StakingInfo): void {
  known = info.fixedAddresses
}

/** Whether texts about public exports should mention fixed HD staking addresses. */
export function useFixedStakingAddresses(): boolean {
  const [value, setValue] = useState(known ?? false)
  useEffect(() => {
    if (known !== null) return
    let alive = true
    void wallet.stakingInfo().then((info) => { rememberStakingInfo(info); if (alive) setValue(info.fixedAddresses) }).catch(() => {})
    return () => { alive = false }
  }, [])
  return value
}
