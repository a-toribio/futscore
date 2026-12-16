import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { useCast } from '@/hooks/useCast'

/**
 * Botón para enviar el directo actual a la televisión (Chromecast / DLNA).
 *
 * - Si no hay cast disponible → no se renderiza nada.
 * - Al hacer clic se abre un menú con los televisores detectados.
 * - Tras elegir uno, se envía la URL del stream.
 *
 * Props:
 *   videoUrl  → URL directa del vídeo (.m3u8, mp4…). Obligatoria.
 *   title     → Título que se muestra en el televisor.
 *   className → clases Tailwind adicionales.
 */
interface CastButtonProps {
  videoUrl: string
  title: string
  className?: string
}

export function CastButton({ videoUrl, title, className }: CastButtonProps) {
  const { state, init, startDiscovery, selectDevice, play, stop } =
    useCast()
  const [open, setOpen] = useState(false)
  const [initialized, setInitialized] = useState(false)

  // Inicializar el cast al montar
  useEffect(() => {
    init().then((available) => {
      setInitialized(available)
      if (available) {
        startDiscovery().catch(() => {})
      }
    })
  }, [init, startDiscovery])

  const isCastable =
    Boolean(videoUrl) &&
    /^https?:\/\/.*(?:\.m3u8|\.(?:mp4|mkv|avi|mov))(?:\?|$)/i.test(videoUrl)

  // Ocultar si no hay cast ni dispositivo seleccionable
  if (!initialized || !state.available) return null

  const handleSelect = async (deviceId: string) => {
    try {
      await selectDevice(deviceId)
      setOpen(false)
      await play({ url: videoUrl, title })
    } catch (err) {
      // El error ya se refleja en state.error; la UI lo muestra abajo
      setOpen(false)
    }
  }

  const handleStop = async () => {
    await stop()
    setOpen(false)
  }

  return (
    <>
      {/* Botón principal de enviar */}
      <button
        type="button"
        onClick={() => {
          if (!state.discovering) {
            startDiscovery().catch(() => {})
          }
          setOpen(true)
        }}
        disabled={state.discovering || state.playing}
        className={clsx(
          'flex items-center gap-2 shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
          state.playing
            ? 'border-red-500/50 bg-red-500/10 text-red-300 hover:bg-red-500/20'
            : 'border-gray-600 bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed',
          className,
        )}
        title={
          state.playing
            ? 'Detener envío a la TV'
            : state.discovering
              ? 'Buscando televisores…'
              : 'Enviar directo a la televisión'
        }
        aria-label={
          state.playing
            ? 'Detener envío a la TV'
            : state.discovering
              ? 'Buscando televisores'
              : 'Enviar directo a la televisión'
        }
      >
        {state.discovering ? (
          <>
            <svg className="animate-spin -ml-1 mr-2 h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
            </svg>
            Buscando…
          </>
        ) : state.playing ? (
          <>
            <svg className="mr-1 h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            Enviando a TV
          </>
        ) : (
          <>
            <svg className="mr-1 h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 0a3 3 0 100-2.684l-6.632 0zM12 12l.354.3537a1 1 0 01-1.415 1.414l-1.239-1.239a1 1 0 011.415-1.414l1.239 1.239zM16.5 8.5a1 1 0 01-1 1v3a1 1 0 01-1-1V7a1 1 0 011-1h3a1 1 0 011 1v3a1 1 0 01-1 1h-3z" />
            </svg>
            TV
          </>
        )}
      </button>

      {/* Panel de selección de dispositivos */}
      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center p-4 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false)
          }}
        >
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />

          <div className="w-full max-w-md rounded-xl border border-gray-700 bg-gray-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-gray-800 bg-gray-950/90 px-4 py-3">
              <h3 className="font-semibold text-white text-sm">Elegir televisor</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
                aria-label="Cerrar"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="px-4 py-3">
              {state.discovering ? (
                <div className="flex flex-col items-center justify-center py-6 text-center text-sm text-gray-400">
                  Buscando televisores en la red…
                </div>
              ) : state.devices.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-6 text-center text-sm text-gray-400">
                  <p>No se encontró ningún televisor.</p>
                  <p className="mt-1 text-xs text-gray-500">
                    Asegúrate de que el móvil y la TV estén en la misma Wi-Fi.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-gray-800">
                  {state.devices.map((device) => {
                    const selected = state.selected?.id === device.id
                    return (
                      <li key={device.id}>
                        <button
                          type="button"
                          onClick={() => handleSelect(device.id)}
                          disabled={selected && state.playing}
                          className={clsx(
                            'w-full flex items-center justify-between gap-3 px-3 py-3 text-left transition-colors cursor-pointer',
                            selected
                              ? 'bg-gray-800 border-l-2 border-green-500'
                              : 'bg-gray-900/50 hover:bg-gray-800/50',
                            (selected && state.playing)
                              ? 'opacity-60 cursor-default'
                              : '',
                          )}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-white">{device.name}</span>
                              {device.type === 'chromecast' ? (
                                <span className="size-2 rounded-full bg-blue-500" />
                              ) : (
                                <span className="size-2 rounded-full bg-green-500" />
                              )}
                            </div>
                            <div className="text-[11px] text-gray-500 truncate max-w-[200px]">
                              {device.description || device.type}
                            </div>
                          </div>
                          {selected && state.playing ? (
                            <span className="text-xs text-green-400 font-medium">Enviando</span>
                          ) : null}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            {state.selected && state.playing && (
              <div className="border-t border-gray-800 bg-gray-950/90 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-gray-400">Enviando a</p>
                    <p className="text-sm font-medium text-white">{state.selected.name}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleStop}
                    className="rounded-lg px-3 py-1.5 text-xs font-medium text-red-400 border border-red-500/30 hover:bg-red-500/10 transition-colors"
                  >
                    Detener
                  </button>
                </div>
                <p className="mt-2 text-xs text-gray-500">
                  Para cambiar de televisión o dejar de enviar, pulsa Detener.
                </p>
              </div>
            )}

            {!state.selected && (
              <div className="border-t border-gray-800 bg-gray-950/80 px-4 py-3">
                <p className="text-xs text-gray-500">
                  Selecciona un televisor para enviar el directo. Solo funciona con
                  URLs de vídeo directas (sin DRM).
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mensaje de error si lo hay */}
      {state.error && (
        <div className="mt-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {state.error}
        </div>
      )}

      {/* Si no es una URL castable, avisar sutilmente */}
      {!isCastable && state.available && (
        <p className="mt-1 text-[10px] text-gray-500">
          Este directo no se puede enviar a la TV (requiere URL de vídeo directa).
        </p>
      )}
    </>
  )
}
