import { useCallback, useEffect, useRef, useState } from 'react'
import {
  castService,
  type CastState,
  type CastPlayOptions,
} from '@/services/cast'

/**
 * Hook para enviar directos a la televisión (Chromecast / DLNA).
 *
 * Uso:
 *   const { state, startDiscovery, selectDevice, play, stop, disconnect } = useCast()
 *
 * El hook se suscribe a los eventos del plugin nativo y mantiene el estado
 * React sincronizado con el estado real del cast.
 */
export function useCast() {
  const [state, setState] = useState<CastState>(castService.getState())
  const mounted = useRef(true)

  // Sincronizar estado cada vez que cambia el servicio
  const sync = useCallback(() => {
    if (!mounted.current) return
    setState(castService.getState())
  }, [])

  const unsubscribe = castService.onEvent((event) => {
    sync()
    // Si cambia la lista de dispositivos o hay un error, refrescar
    if (event.type === 'error' && event.payload) {
      setState((prev) => ({ ...prev, error: String(event.payload) }))
    }
  })

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      unsubscribe()
    }
  }, [unsubscribe])

  const init = useCallback(async () => {
    const available = await castService.init()
    sync()
    return available
  }, [sync])

  const startDiscovery = useCallback(async () => {
    const devices = await castService.startDiscovery()
    sync()
    return devices
  }, [sync])

  const stopDiscovery = useCallback(async () => {
    await castService.stopDiscovery()
    sync()
  }, [sync])

  const selectDevice = useCallback(
    async (deviceId: string) => {
      const device = await castService.selectDevice(deviceId)
      sync()
      return device
    },
    [sync],
  )

  const play = useCallback(
    async (options: CastPlayOptions) => {
      await castService.play(options)
      sync()
    },
    [sync],
  )

  const stop = useCallback(async () => {
    await castService.stop()
    sync()
  }, [sync])

  const disconnect = useCallback(async () => {
    await castService.disconnect()
    sync()
  }, [sync])

  return {
    state,
    init,
    startDiscovery,
    stopDiscovery,
    selectDevice,
    play,
    stop,
    disconnect,
    castService, // para acceder a métodos avanzados (isCastableUrl, getSelectedDevice…)
  }
}
