import { useEffect, useRef, useState } from 'react'
import { decodeTodopelotaUrl, type TodopelotaChannel } from '@/services/real/todopelota'

interface TodopelotaPlayerModalProps {
  isOpen: boolean
  onClose: () => void
  channel: TodopelotaChannel
  matchTitle: string
}

export function TodopelotaPlayerModal({
  isOpen,
  onClose,
  channel,
  matchTitle,
}: TodopelotaPlayerModalProps) {
  const [streamUrl, setStreamUrl] = useState<string>('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  // Decodificar URL al abrir o cambiar de canal
  useEffect(() => {
    if (!isOpen) return

    setIsLoading(true)
    setError(null)
    const decoded = decodeTodopelotaUrl(channel.url)

    if (decoded) {
      setStreamUrl(decoded)
    } else {
      setStreamUrl('')
      setError('No se pudo decodificar la URL del stream')
      setIsLoading(false)
    }
  }, [isOpen, channel.url])

  // Fallback por si el iframe externo tarda en disparar onLoad
  useEffect(() => {
    if (!isOpen || !streamUrl || !isLoading) return
    const timer = window.setTimeout(() => setIsLoading(false), 7000)
    return () => window.clearTimeout(timer)
  }, [isOpen, streamUrl, isLoading])

  const handleIframeLoad = () => {
    setIsLoading(false)
  }

  const handleReload = () => {
    if (!iframeRef.current || !streamUrl) return
    setIsLoading(true)
    setError(null)
    const current = streamUrl
    iframeRef.current.src = 'about:blank'
    requestAnimationFrame(() => {
      if (iframeRef.current) {
        iframeRef.current.src = current
      }
    })
  }

  const handleFullscreen = () => {
    if (!containerRef.current) return
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    } else {
      containerRef.current.requestFullscreen().catch(() => {})
    }
  }

  // Cerrar con Escape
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

  if (!isOpen) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 backdrop-blur-sm p-2 sm:p-4"
    >
      {/* Overlay para cerrar */}
      <div
        className="absolute inset-0"
        aria-hidden="true"
        onClick={onClose}
      />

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
            {channel.calidad && (
              <span className="hidden sm:inline-block shrink-0 rounded border border-green-500/30 bg-green-600/20 px-2 py-0.5 text-xs text-green-400">
                {channel.calidad}
              </span>
            )}
            <span className="hidden md:inline text-xs text-gray-500">·</span>
            <span className="hidden md:inline truncate max-w-[200px] text-xs text-gray-400">
              {channel.nombre}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
              <p className="text-sm text-gray-300">Cargando señal...</p>
            </div>
          )}

          {error && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black p-6 text-center text-white">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-red-500">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <p className="text-sm text-red-400">{error}</p>
              <button
                type="button"
                onClick={handleReload}
                className="mt-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-green-500 cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          )}

          {/* El iframe se monta directamente para que pueda disparar onLoad; sandbox bloquea popups y redirecciones */}
          {streamUrl && !error && (
            <iframe
              ref={iframeRef}
              src={streamUrl}
              title={`Reproductor en directo: ${matchTitle}`}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
              className="absolute inset-0 h-full w-full border-0"
              onLoad={handleIframeLoad}
            />
          )}
        </div>
      </div>
    </div>
  )
}