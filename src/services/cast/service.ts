import type {
  CastDevice,
  CastState,
  CastEvent,
  CastEventType,
  CastPlayOptions,
  CastDeviceType,
} from './types'

/**
 * Capa de abstracción sobre el plugin Capacitor nativo `Cast` (Android).
 *
 * Flujo típico desde la UI:
 *   1. castService.init()           → comprueba disponibilidad
 *   2. castService.startDiscovery() → empieza a buscar televisores en la red
 *   3. (UI muestra lista de devices) → el usuario elige uno → castService.selectDevice(id)
 *   4. castService.play({ url, title }) → envía el directo al televisor
 *   5. castService.stop() / disconnect()
 *
 * Si el plugin nativo no está instalado (web preview, compilación sin Android),
 * todas las operaciones devuelven available: false y la UI puede ocultar el botón.
 */
export class CastService {
  private plugin: any | null = null
  private state: CastState = {
    available: false,
    discovering: false,
    devices: [],
    selected: null,
    playing: false,
    error: null,
  }

  private listeners = new Set<(event: CastEvent) => void>()

  constructor() {
    this.tryLoadPlugin()
  }

  private tryLoadPlugin() {
    try {
      // El plugin se expone globalmente por Capacitor: window.Plugins.Cast
      // o a través de @capacitor/core si se registra como plugin oficial.
      const w: any = window
      const cap = w.Capacitor?.Plugins?.Cast || w.Plugins?.Cast
      if (cap) {
        this.plugin = cap
        this.state.available = true
      }
    } catch {
      // plugin no disponible en este entorno (web, iOS por ahora)
      this.plugin = null
      this.state.available = false
    }
  }

  /** Estado actual (síncrono, útil para la UI). */
  getState(): CastState {
    return { ...this.state }
  }

  /** Suscribirse a eventos del cast. Devuelve función para cancelar. */
  onEvent(listener: (event: CastEvent) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit(type: CastEventType, payload?: any) {
    const event: CastEvent = { type, payload }
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch {
        // evitar que un listener roto rompa los demás
      }
    }
  }

  // ========================================================================
  // API principal
  // ========================================================================

  /** Inicializar y comprobar disponibilidad del cast. */
  async init(): Promise<boolean> {
    if (!this.plugin) {
      this.state.available = false
      return false
    }
    try {
      const result = await this.plugin.isAvailable()
      this.state.available = Boolean(result?.available)
      return this.state.available
    } catch (err) {
      this.state.available = false
      this.state.error = `No se pudo inicializar el envío a TV: ${err}`
      return false
    }
  }

  /** Empezar a descubrir dispositivos en la red (Chromecast + DLNA). */
  async startDiscovery(): Promise<CastDevice[]> {
    if (!this.plugin) {
      this.state.error = 'El envío a TV no está disponible en esta plataforma.'
      throw new Error(this.state.error)
    }
    this.state.discovering = true
    this.state.error = null
    try {
      await this.plugin.startDiscovery()
      // El plugin notifica los dispositivos a través de eventos o getDevices.
      const result = await this.plugin.getDevices()
      const devices = (result?.devices || []).map((d: any) => ({
        id: d.id,
        name: d.name,
        description: d.description || '',
        type: (d.type || 'unknown') as CastDeviceType,
        connected: Boolean(d.connected),
      }))
      this.state.devices = devices
      this.emit('devicesChanged', devices)
      return devices
    } catch (err) {
      this.state.error = `Error buscando televisores: ${err}`
      throw err
    } finally {
      this.state.discovering = false
    }
  }

  /** Detener el descubrimiento. */
  async stopDiscovery(): Promise<void> {
    if (!this.plugin) return
    this.state.discovering = false
    try {
      await this.plugin.stopDiscovery()
    } catch {
      // ignorar
    }
  }

  /** Seleccionar un dispositivo como destino. */
  async selectDevice(deviceId: string): Promise<CastDevice> {
    if (!this.plugin) {
      throw new Error('Cast no disponible')
    }
    const device = this.state.devices.find((d) => d.id === deviceId)
    if (!device) {
      throw new Error(`Dispositivo no encontrado: ${deviceId}`)
    }
    await this.plugin.selectDevice({ id: deviceId })
    this.state.selected = device
    this.emit('devicesChanged', this.state.devices)
    return device
  }

  /** Obtener el dispositivo actualmente seleccionado. */
  getSelectedDevice(): CastDevice | null {
    return this.state.selected
  }

  /**
   * Enviar un vídeo al dispositivo seleccionado.
   * `url` debe ser una URL directa de vídeo (HLS .m3u8 sin DRM, MP4…).
   * No funcionan iframes de terceros ni streams con DRM.
   */
  async play(options: CastPlayOptions): Promise<void> {
    if (!this.plugin) {
      throw new Error('El envío a TV no está disponible en esta plataforma.')
    }
    if (!this.state.selected) {
      throw new Error('No hay ningún televisor seleccionado.')
    }
    try {
      await this.plugin.play({
        url: options.url,
        title: options.title,
      })
      this.state.playing = true
      this.state.error = null
      this.emit('playStarted', {
        device: this.state.selected,
        url: options.url,
        title: options.title,
      })
    } catch (err) {
      this.state.error = `No se pudo enviar al televisor: ${err}`
      throw err
    }
  }

  /** Detener la reproducción en el televisor (sin desvincular el dispositivo). */
  async stop(): Promise<void> {
    if (!this.plugin) return
    if (!this.state.selected) return
    try {
      await this.plugin.stop()
    } catch {
      // ignorar
    }
    this.state.playing = false
    this.emit('playStopped', { device: this.state.selected })
  }

  /** Desvincular el dispositivo y limpiar estado. */
  async disconnect(): Promise<void> {
    if (!this.plugin) return
    await this.stopDiscovery()
    try {
      await this.plugin.disconnect()
    } catch {
      // ignorar
    }
    this.state.selected = null
    this.state.playing = false
    this.state.devices = []
    this.emit('devicesChanged', [])
  }

  /** Comprobar si una URL es segura para enviar a la televisión.
   *
   * Solo se permiten flujos de vídeo DIRECTOS (HLS .m3u8, archivos de vídeo).
   * Se RECHAZAN expresamente páginas HTML genéricas (iframes de reproductores de
   * terceros), porque esas páginas llevan anuncios, pop-ups y redirecciones que
   * no queremos ni en el móvil ni, mucho menos, en la televisión.
   */
  isCastableUrl(url: string): boolean {
    if (!url) return false
    const lower = url.toLowerCase()
    // HLS directo (flujo de vídeo puro, sin anuncios de página web)
    if (lower.includes('.m3u8')) return true
    // Archivos de vídeo comunes
    if (/\.(mp4|mkv|avi|mov|ts)(\?|$)/i.test(lower)) return true
    // Cualquier otra cosa (página HTML, iframe, etc.) NO es castable de forma segura
    return false
  }
}

// Instancia única (singleton) usada por toda la app
export const castService = new CastService()
