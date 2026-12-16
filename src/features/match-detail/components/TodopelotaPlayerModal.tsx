import clsx from 'clsx'
import Hls from 'hls.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CastButton } from '@/components/CastButton'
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

const HOST_SCORE_STORAGE_KEY = 'futscore:tp-host-scores'

function getChannelHost(channel: TodopelotaChannel): string {
  const decoded = channel.url ? decodeRawTodopelotaUrl(channel.url) : ''
  if (!decoded) return ''
  try {
    return new URL(decoded).hostname.toLowerCase()
  } catch {
    return ''
  }
}

function readHostScores(): Record<string, number> {
  try {
    const raw = localStorage.getItem(HOST_SCORE_STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {}
  } catch {
    return {}
  }
}

function updateHostScore(host: string, delta: number): void {
  if (!host) return
  try {
    const scores = readHostScores()
    const next = Math.max(-5, Math.min(5, (scores[host] ?? 0) + delta))
    scores[host] = next
    localStorage.setItem(HOST_SCORE_STORAGE_KEY, JSON.stringify(scores))
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function getChannelPriority(channel: TodopelotaChannel): number {
  const decoded = channel.url ? decodeRawTodopelotaUrl(channel.url) : ''
  if (decoded && /\.m3u8(\?|$)/i.test(decoded)) return 0
  if (decoded) return 1
  if (channel.officialUrl) return 2
  return 3
}

export function TodopelotaPlayerModal({
  isOpen,
  onClose,
  channels,
  matchTitle,
}: TodopelotaPlayerModalProps) {
  const orderedChannels = useMemo(() => {
    const usable = channels.filter((ch) => {
      const decoded = ch.url ? decodeRawTodopelotaUrl(ch.url) : ''
      return Boolean(decoded || ch.officialUrl)
    })
    const base = usable.length > 0 ? usable : channels
    const hostScores = readHostScores()
    return [...base].sort((a, b) => {
      const prioDiff = getChannelPriority(a) - getChannelPriority(b)
      if (prioDiff !== 0) return prioDiff
      const scoreA = hostScores[getChannelHost(a)] ?? 0
      const scoreB = hostScores[getChannelHost(b)] ?? 0
      return scoreB - scoreA
    })
  }, [channels])

  const [selectedIndex, setSelectedIndex] = useState(0)
  const [useProxy, setUseProxy] = useState(false)
  const [reloadCount, setReloadCount] = useState(0)
  const [streamUrl, setStreamUrl] = useState<string>('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dismissedIframeNotice, setDismissedIframeNotice] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const loadedAtRef = useRef<number | null>(null)
  const failedIndicesRef = useRef<Set<number>>(new Set())

  const activeChannel = orderedChannels[selectedIndex] ?? orderedChannels[0]
  const isHlsStream = /\.m3u8(\?|$)/i.test(streamUrl)

  const tryNextWorkingChannel = useCallback(
    (failedIdx: number): boolean => {
      failedIndicesRef.current.add(failedIdx)
      const nextIdx = orderedChannels.findIndex(
        (ch, idx) =>
          !failedIndicesRef.current.has(idx) &&
          Boolean(ch.url ? decodeRawTodopelotaUrl(ch.url) : ch.officialUrl),
      )
      if (nextIdx !== -1) {
        loadedAtRef.current = null
        setSelectedIndex(nextIdx)
        setReloadCount(0)
        return true
      }
      return false
    },
    [orderedChannels],
  )

  useEffect(() => {
    if (isOpen) {
      failedIndicesRef.current.clear()
      setSelectedIndex(0)
      setUseProxy(false)
      setReloadCount(0)
      loadedAtRef.current = null
    }
  }, [isOpen, orderedChannels])

  useEffect(() => {
    if (!isOpen || !activeChannel) return

    loadedAtRef.current = null
    setIsLoading(true)
    setError(null)
    setDismissedIframeNotice(false)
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
    const timer = window.setTimeout(() => {
      if (loadedAtRef.current === null && tryNextWorkingChannel(selectedIndex)) {
        return
      }
      setIsLoading(false)
    }, 6000)
    return () => window.clearTimeout(timer)
  }, [isOpen, streamUrl, isLoading, isHlsStream, reloadCount, selectedIndex, tryNextWorkingChannel])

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
          if (tryNextWorkingChannel(selectedIndex)) return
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
  }, [isOpen, streamUrl, isHlsStream, reloadCount, selectedIndex, tryNextWorkingChannel])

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
    setDismissedIframeNotice(false)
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

            {orderedChannels.length > 1 && (
              <select
                value={selectedIndex}
                onChange={(e) => {
                  const nextIdx = Number(e.target.value)
                  const prevChannel = orderedChannels[selectedIndex]
                  const nextChannel = orderedChannels[nextIdx]
                  if (prevChannel && nextChannel && nextIdx !== selectedIndex) {
                    updateHostScore(getChannelHost(prevChannel), -1)
                    updateHostScore(getChannelHost(nextChannel), 1)
                  }
                  loadedAtRef.current = null
                  setSelectedIndex(nextIdx)
                  setReloadCount(0)
                }}
                aria-label="Seleccionar señal"
                title="Cambiar señal"
                className="h-8 max-w-[140px] sm:max-w-[190px] truncate rounded-lg border border-gray-700 bg-gray-800 px-2 text-xs font-medium text-gray-200 transition-colors hover:bg-gray-700 hover:text-white focus:outline-none focus:ring-1 focus:ring-green-500 cursor-pointer"
              >
                {orderedChannels.map((ch, idx) => (
                  <option key={`${ch.nombre}-${idx}`} value={idx}>
                    {ch.nombre}
                    {ch.calidad ? ` (${ch.calidad})` : ''}
                  </option>
                ))}
              </select>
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

            {/* Enviar a la televisión (Chromecast / DLNA). Solo con stream directo (HLS) */}
            {streamUrl && !error && isHlsStream && (
              <CastButton videoUrl={streamUrl} title={matchTitle} />
            )}

          </div>
        </div>

        {/* Aviso no bloqueante cuando se reproduce mediante iframe (página web de terceros) */}
        {streamUrl && !error && !isHlsStream && !dismissedIframeNotice && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/20 bg-amber-950/40 px-4 py-1.5 text-xs text-amber-200">
            <span>
              Señal web protegida (pop-ups y anuncios bloqueados). Por seguridad, no se enviará a la TV.
            </span>
            <button
              type="button"
              onClick={() => setDismissedIframeNotice(true)}
              className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20 cursor-pointer"
              aria-label="Ocultar aviso"
            >
              Ocultar
            </button>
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
              // Sandbox restrictivo: bloquea descargas y navegación superior;
              // allow-popups se mantiene porque varios reproductores lo requieren al pulsar Play
              // (en Android, MainActivity bloquea los pop-ups y anuncios a nivel nativo).
              sandbox="allow-same-origin allow-scripts allow-popups allow-presentation allow-autoplay allow-encrypted-media allow-fullscreen"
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