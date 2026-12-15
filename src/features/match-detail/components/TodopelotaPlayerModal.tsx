import clsx from 'clsx'
import Hls from 'hls.js'
import { useEffect, useRef, useState } from 'react'
import {
  decodeRawTodopelotaUrl,
  decodeTodopelotaUrl,
  hasTodopelotaProxy,
  type TodopelotaChannel,
} from '@/services/real/todopelota'

interface TodopelotaPlayerModalProps {
  isOpen: boolean
  onClose: () => void
  channels: TodopelotaChannel[]
  matchTitle: string
}

export function TodopelotaPlayerModal({
  isOpen,
  onClose,
  channels,
  matchTitle,
}: TodopelotaPlayerModalProps) {
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [useProxy, setUseProxy] = useState(false)
  const [reloadCount, setReloadCount] = useState(0)
  const [streamUrl, setStreamUrl] = useState<string>('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const loadedAtRef = useRef<number | null>(null)

  const activeChannel = channels[selectedIndex] ?? channels[0]
  const isHlsStream = /\.m3u8(\?|$)/i.test(streamUrl)

  useEffect(() => {
    if (isOpen) {
      setSelectedIndex(0)
      setUseProxy(false)
      setReloadCount(0)
      loadedAtRef.current = null
    }
  }, [isOpen, channels])

  useEffect(() => {
    if (!isOpen || !activeChannel) return

    loadedAtRef.current = null
    setIsLoading(true)
    setError(null)
    const resolved = activeChannel.isFta
      ? (activeChannel.url
          ? decodeRawTodopelotaUrl(activeChannel.url)
          : activeChannel.officialUrl ?? '')
      : decodeTodopelotaUrl(activeChannel.url, useProxy)

    if (resolved) {
      setStreamUrl(resolved)
    } else if (activeChannel.officialUrl) {
      setStreamUrl('')
      setError('Esta cadena no tiene señal directa integrada. Puedes abrir su emisión oficial o probar otra señal arriba.')
      setIsLoading(false)
    } else {
      setStreamUrl('')
      setError('Este canal no tiene señal asignada todavía. Prueba otra opción arriba.')
      setIsLoading(false)
    }
  }, [isOpen, activeChannel, useProxy])

  useEffect(() => {
    if (!isOpen || !streamUrl || !isLoading || isHlsStream) return
    const timer = window.setTimeout(() => setIsLoading(false), 6000)
    return () => window.clearTimeout(timer)
  }, [isOpen, streamUrl, isLoading, isHlsStream, reloadCount])

  useEffect(() => {
    if (!isOpen || !streamUrl || !isHlsStream || !videoRef.current) return

    const video = videoRef.current
    let hls: Hls | null = null

    const handleReady = () => {
      setIsLoading(false)
      video.play().catch(() => {})
    }

    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: true })
      hls.loadSource(streamUrl)
      hls.attachMedia(video)
      hls.on(Hls.Events.MANIFEST_PARSED, handleReady)
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          setIsLoading(false)
          setError('No se pudo cargar la emisión en abierto (puede estar geobloqueada fuera de España o sin derechos web para este evento).')
        }
      })
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = streamUrl
      video.addEventListener('loadedmetadata', handleReady)
    } else {
      setIsLoading(false)
      setError('Este navegador no permite reproducir HLS directamente.')
    }

    return () => {
      video.removeEventListener('loadedmetadata', handleReady)
      hls?.destroy()
    }
  }, [isOpen, streamUrl, isHlsStream, reloadCount])

  const handleIframeLoad = () => {
    const now = Date.now()
    if (loadedAtRef.current !== null && now - loadedAtRef.current > 2000) {
      loadedAtRef.current = null
      setIsLoading(true)
      setReloadCount((count) => count + 1)
      return
    }

    loadedAtRef.current = now
    setIsLoading(false)
  }

  const handleReload = () => {
    if (!streamUrl) return
    loadedAtRef.current = null
    setIsLoading(true)
    setError(null)
    setReloadCount((c) => c + 1)
  }

  const handleFullscreen = () => {
    if (!containerRef.current) return
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    } else {
      containerRef.current.requestFullscreen().catch(() => {})
    }
  }

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [isOpen, onClose])

  if (!isOpen || !activeChannel) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-title"
      className="safe-area-overlay fixed inset-0 z-[60] flex items-center justify-center bg-black/90 backdrop-blur-sm p-2 sm:p-4"
    >
      <div className="absolute inset-0" aria-hidden="true" onClick={onClose} />

      <div className="relative flex w-full max-w-5xl max-h-[95vh] flex-col overflow-hidden rounded-xl border border-gray-800 bg-black shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-800 bg-gray-950/90 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded bg-red-600/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-red-400 border border-red-500/30 shrink-0">
              <span className="size-1.5 rounded-full bg-red-500 animate-pulse" />
              En vivo
            </span>
            <h2 id="player-title" className="truncate font-semibold text-white text-sm sm:text-base">
              {matchTitle}
            </h2>
            {activeChannel.calidad && (
              <span className="hidden sm:inline-block shrink-0 rounded border border-green-500/30 bg-green-600/20 px-2 py-0.5 text-xs text-green-400">
                {activeChannel.calidad}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasTodopelotaProxy && !activeChannel.isFta && (
              <button
                type="button"
                onClick={() => {
                  loadedAtRef.current = null
                  setUseProxy((prev) => !prev)
                  setReloadCount(0)
                }}
                className={clsx(
                  'h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer',
                  useProxy
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                    : 'border-gray-700 bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-white',
                )}
                title="Cambiar entre conexión directa (recomendada para DRM) y proxy Cloudflare"
              >
                {useProxy ? 'Modo: Proxy' : 'Modo: Directo'}
              </button>
            )}

            <button
              type="button"
              onClick={handleReload}
              className="flex size-8 items-center justify-center rounded-lg border border-gray-700 bg-gray-800 text-gray-300 transition-colors hover:bg-gray-700 hover:text-white cursor-pointer"
              aria-label="Recargar reproductor"
              title="Recargar señal"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 4v6h-6" />
                <path d="M1 20v-6h6" />
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
              </svg>
            </button>

            <button
              type="button"
              onClick={handleFullscreen}
              className="flex size-8 items-center justify-center rounded-lg border border-gray-700 bg-gray-800 text-gray-300 transition-colors hover:bg-gray-700 hover:text-white cursor-pointer"
              aria-label="Pantalla completa"
              title="Pantalla completa"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
                <path d="M3 16v3a2 2 0 0 0 2 2h3" />
                <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
              </svg>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex size-8 items-center justify-center rounded-lg border border-gray-700 bg-gray-800 text-gray-300 transition-colors hover:bg-gray-700 hover:text-white cursor-pointer"
              aria-label="Cerrar reproductor"
              title="Cerrar"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* Selector de canales */}
        {channels.length > 1 && (
          <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-gray-800 bg-gray-900/90 px-4 py-2 [scrollbar-width:none]">
            <span className="shrink-0 text-[11px] font-medium text-gray-400 mr-1">
              Señal:
            </span>
            {channels.map((ch, idx) => (
              <button
                key={`${ch.nombre}-${idx}`}
                type="button"
                onClick={() => {
                  loadedAtRef.current = null
                  setSelectedIndex(idx)
                  setReloadCount(0)
                }}
                className={clsx(
                  'shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  idx === selectedIndex
                    ? 'bg-green-600 text-white shadow-sm'
                    : 'bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-white',
                )}
              >
                {ch.nombre}
                {ch.calidad ? ` (${ch.calidad})` : ''}
              </button>
            ))}
          </div>
        )}

        {/* Área del reproductor */}
        <div
          ref={containerRef}
          className="relative flex-1 min-h-0 w-full bg-black overflow-hidden"
          style={{ aspectRatio: '16/9' }}
        >
          {isLoading && !error && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/80 text-white">
              <svg className="animate-spin text-green-500" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                <path d="M12 2a10 10 0 0 1 10 10" strokeLinecap="round" />
              </svg>
              <p className="text-sm text-gray-300">Cargando {activeChannel.nombre}...</p>
            </div>
          )}

          {error && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black p-6 text-center text-white">
              <p className="max-w-md text-sm text-red-400">{error}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {streamUrl && (
                  <button
                    type="button"
                    onClick={handleReload}
                    className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-green-500 cursor-pointer"
                  >
                    Reintentar
                  </button>
                )}
                {activeChannel.officialUrl && (
                  <a
                    href={activeChannel.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-gray-700 bg-gray-800 px-4 py-2 text-sm font-medium text-gray-200 transition-colors hover:bg-gray-700 hover:text-white"
                  >
                    Abrir web oficial
                  </a>
                )}
              </div>
            </div>
          )}

          {streamUrl && !error && isHlsStream && (
            <video
              key={`${streamUrl}-${reloadCount}`}
              ref={videoRef}
              controls
              autoPlay
              playsInline
              className="absolute inset-0 h-full w-full bg-black"
            />
          )}

          {streamUrl && !error && !isHlsStream && (
            <iframe
              key={`${streamUrl}-${reloadCount}`}
              src={streamUrl}
              title={`Reproductor en directo: ${matchTitle} - ${activeChannel.nombre}`}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              className="absolute inset-0 h-full w-full border-0"
              onLoad={handleIframeLoad}
            />
          )}
        </div>
      </div>
    </div>
  )
}