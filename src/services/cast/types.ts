// ── Tipos del sistema de envío a TV (Chromecast / DLNA) ──

export type CastDeviceType = 'chromecast' | 'dlna' | 'unknown';

export interface CastDevice {
  id: string
  name: string
  description?: string
  type: CastDeviceType
  connected: boolean
}

export interface CastState {
  available: boolean
  discovering: boolean
  devices: CastDevice[]
  selected: CastDevice | null
  playing: boolean
  error: string | null
}

export interface CastPlayOptions {
  url: string           // URL directa del vídeo (HLS .m3u8, MP4…)
  title: string         // Título mostrado en el receptor
  matchTitle?: string   // Partido (para mostrar en la UI)
}

export type CastEventType =
  | 'devicesChanged'
  | 'playStarted'
  | 'playStopped'
  | 'error'

export interface CastEvent {
  type: CastEventType
  payload?: any
}
