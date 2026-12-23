import { useCallback, useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'

export function usePwaUpdate() {
  const [needRefresh, setNeedRefresh] = useState(false)
  const [updating, setUpdating] = useState(false)
  const updateRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null)

  useEffect(() => {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setNeedRefresh(true)
      },
    })
    updateRef.current = updateSW
  }, [])

  const applyUpdate = useCallback(() => {
    setUpdating(true)
    void updateRef.current?.(true)
  }, [])

  return { needRefresh, updating, applyUpdate }
}
