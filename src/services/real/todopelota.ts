import type { Match } from '@/types'

export interface TodopelotaChannel {
  nombre: string
  calidad: string
  url: string // URL relativa: /eventos.html?r=...
  isFta?: boolean
  officialUrl?: string
}

export interface TodopelotaEvent {
  clase: string
  titulo: string
  hora: string
  canales: TodopelotaChannel[]
}

const TODOPELOTA_PROXY_URL = (import.meta.env.VITE_TODOPELOTA_PROXY_URL as string | undefined)
  ?.trim()
  .replace(/\/+$/, '')

const TODOPELOTA_SCRIPT_ENDPOINTS = [
  'https://todopelota.li/eventos.js',
  'https://todopelota.ad/eventos.js',
]

let eventosCache: { data: TodopelotaEvent[]; timestamp: number } | null = null
const CACHE_TTL_MS = 3 * 60 * 1000 // 3 minutos

export const hasTodopelotaProxy = Boolean(TODOPELOTA_PROXY_URL)

/**
 * Obtiene EVENTOS_DATA desde el Worker proxy (si está configurado) o directamente desde TodoPelota
 */
export async function fetchTodopelotaEvents(): Promise<TodopelotaEvent[]> {
  const now = Date.now()

  if (eventosCache && now - eventosCache.timestamp < CACHE_TTL_MS) {
    return eventosCache.data
  }

  if (TODOPELOTA_PROXY_URL) {
    try {
      const response = await fetch(`${TODOPELOTA_PROXY_URL}/eventos`)

      if (response.ok) {
        const events = parseTodopelotaResponse(await response.text())
        if (events.length > 0) {
          eventosCache = { data: events, timestamp: now }
          return events
        }
      }
    } catch {
      // Fallback a carga directa si el proxy falla
    }
  }

  for (const endpoint of TODOPELOTA_SCRIPT_ENDPOINTS) {
    try {
      const events = await loadTodopelotaScript(endpoint)

      if (events.length > 0) {
        eventosCache = { data: events, timestamp: now }
        return events
      }
    } catch {
      // Intentar siguiente endpoint
    }
  }

  return eventosCache?.data ?? []
}

function parseTodopelotaResponse(rawText: string): TodopelotaEvent[] {
  try {
    const parsed: unknown = rawText.trim().startsWith('[')
      ? JSON.parse(rawText)
      : parseEventosJS(rawText)
    return isTodopelotaEvents(parsed) ? parsed : []
  } catch (error) {
    console.error('[Todopelota] Error parsing events response:', error)
    return []
  }
}

function isTodopelotaEvents(value: unknown): value is TodopelotaEvent[] {
  return (
    Array.isArray(value) &&
    value.every(
      (event: unknown) =>
        isRecord(event) &&
        typeof event.titulo === 'string' &&
        typeof event.hora === 'string' &&
        Array.isArray(event.canales) &&
        event.canales.every(
          (channel: unknown) =>
            isRecord(channel) &&
            typeof channel.nombre === 'string' &&
            typeof channel.calidad === 'string' &&
            typeof channel.url === 'string',
        ),
    )
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function loadTodopelotaScript(endpoint: string): Promise<TodopelotaEvent[]> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.setAttribute('aria-hidden', 'true')
    frame.tabIndex = -1
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden'

    const scriptUrl = new URL(endpoint)
    scriptUrl.searchParams.set('v', String(Math.floor(Date.now() / 60_000)))
    frame.srcdoc = `<!doctype html><script src="${scriptUrl.href}"></script><script>
      try {
        parent.postMessage({ type: 'todopelota-events', events: EVENTOS_DATA }, '*')
      } catch {
        parent.postMessage({ type: 'todopelota-events', events: null }, '*')
      }
    </script>`

    const timeout = window.setTimeout(
      () => finish(new Error('Timed out loading TodoPelota events')),
      10_000,
    )

    const handleMessage = (message: MessageEvent<unknown>) => {
      if (message.source !== frame.contentWindow) return

      const data = message.data
      if (
        data === null ||
        typeof data !== 'object' ||
        !('type' in data) ||
        data.type !== 'todopelota-events' ||
        !('events' in data)
      ) {
        return
      }

      if (isTodopelotaEvents(data.events)) {
        finish(undefined, data.events)
      } else {
        finish(new Error('TodoPelota script did not expose a valid event list'))
      }
    }

    function finish(error?: Error, events: TodopelotaEvent[] = []) {
      window.clearTimeout(timeout)
      window.removeEventListener('message', handleMessage)
      frame.remove()
      if (error) reject(error)
      else resolve(events)
    }

    window.addEventListener('message', handleMessage)
    document.body.appendChild(frame)
  })
}

function parseEventosJS(jsContent: string): unknown {
  try {
    const match = jsContent.match(/const\s+EVENTOS_DATA\s*=\s*(\[[\s\S]*?\]);?\s*(?:\n|$)/)
    if (!match) return []

    const arrayString = match[1]

    const jsonString = arrayString
      .replace(
        /('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|(\b[a-zA-Z_$][\w$]*\b)\s*:/g,
        (_full, strLiteral: string | undefined, key: string | undefined) => {
          if (strLiteral !== undefined) {
            if (strLiteral.startsWith("'")) {
              const inner = strLiteral
                .slice(1, -1)
                .replace(/\\'/g, "'")
                .replace(/"/g, '\\"')
              return `"${inner}"`
            }
            return strLiteral
          }
          return `"${key}":`
        },
      )
      .replace(/,\s*([\]}])/g, '$1')

    return JSON.parse(jsonString)
  } catch (error) {
    console.error('[Todopelota] Error parsing EVENTOS_DATA:', error)
    return []
  }
}

/**
 * Extrae y decodifica la URL limpia del canal (devuelve '' si el canal está vacío)
 */
export function decodeRawTodopelotaUrl(encodedUrl: string): string {
  try {
    let rawResult = encodedUrl.trim()
    if (!rawResult) return ''

    if (rawResult.includes('?r=') || rawResult.includes('&r=')) {
      const url = new URL(rawResult, 'https://todopelota.sbs')
      const encoded = url.searchParams.get('r')?.trim()
      if (!encoded) return ''

      const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/')
      const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
      const binary = atob(padded)
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
      rawResult = new TextDecoder().decode(bytes).trim()
    }

    if (!rawResult) return ''

    const resolved = new URL(rawResult, 'https://todopelota.sbs')
    // Descartar enlaces vacíos que apuntan de vuelta a eventos.html sin stream
    if (resolved.pathname.endsWith('/eventos.html') && !resolved.searchParams.get('r')) {
      return ''
    }

    return resolved.href
  } catch {
    return ''
  }
}

/**
 * Devuelve la URL directa del reproductor (para conservar Origin/Referer y DRM)
 * o a través del Worker proxy si se solicita explícitamente
 */
export function decodeTodopelotaUrl(encodedUrl: string, useProxy = false): string {
  const resolvedUrl = decodeRawTodopelotaUrl(encodedUrl)
  if (!resolvedUrl) return ''

  if (useProxy && TODOPELOTA_PROXY_URL) {
    return `${TODOPELOTA_PROXY_URL}/embed?url=${encodeURIComponent(resolvedUrl)}`
  }

  return resolvedUrl
}

const CLUB_NOISE_WORDS = new Set([
  'fc',
  'cf',
  'cd',
  'ud',
  'rcd',
  'ca',
  'ac',
  'sc',
  'afc',
  'ssc',
  'as',
  'ss',
  'club',
  'deportivo',
])

const TEAM_TOKEN_ALIASES: Record<string, string> = {
  ittifaq: 'ettifaq',
  qadisiyah: 'qadsiah',
  qadisiya: 'qadsiah',
  qadisiyyah: 'qadsiah',
  quadisiya: 'qadsiah',
  quadisiyah: 'qadsiah',
  taawon: 'taawoun',
  feiha: 'fayha',
  akhdoud: 'okhdood',
  wahda: 'wehda',
  hazm: 'hazem',
  ahly: 'ahli',
  dhamk: 'damac',
  shabaab: 'shabab',
  khulood: 'kholood',
  orubah: 'orobah',
  raid: 'raed',
}

function tokenizeTeamName(name: string): string[] {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !CLUB_NOISE_WORDS.has(w))
    .map((w) => TEAM_TOKEN_ALIASES[w] ?? w)
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length
  const n = b.length
  const dp = Array.from({ length: n + 1 }, (_, j) => j)

  for (let i = 1; i <= m; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= n; j++) {
      const temp = dp[j]
      dp[j] =
        a[i - 1] === b[j - 1]
          ? prev
          : 1 + Math.min(prev, dp[j], dp[j - 1])
      prev = temp
    }
  }

  return dp[n]
}

function normalizeTeamName(name: string): string {
  return tokenizeTeamName(name).join('')
}

export function extractTeamsFromTodopelotaTitle(
  titulo: string,
): { home: string; away: string; homeTokens: string[]; awayTokens: string[] } | null {
  const colonIdx = titulo.lastIndexOf(': ')
  const teamsPart = colonIdx >= 0 ? titulo.substring(colonIdx + 2) : titulo

  const parts = teamsPart.split(/\s+vs\.?\s+/i)
  if (parts.length !== 2) return null

  return {
    home: normalizeTeamName(parts[0]),
    away: normalizeTeamName(parts[1]),
    homeTokens: tokenizeTeamName(parts[0]),
    awayTokens: tokenizeTeamName(parts[1]),
  }
}

function teamNamesMatch(
  norm1: string,
  tokens1: string[],
  norm2: string,
  tokens2: string[],
): boolean {
  if (!norm1 || !norm2) return false
  if (norm1 === norm2) return true
  if (norm1.length >= 4 && norm2.length >= 4 && (norm1.includes(norm2) || norm2.includes(norm1))) {
    return true
  }

  const common = tokens1.filter((t) => tokens2.includes(t))
  if (common.length >= 2) return true
  if (common.some((t) => t.length >= 5)) return true

  if (norm1.length >= 6 && norm2.length >= 6 && levenshteinDistance(norm1, norm2) <= 1) {
    return true
  }

  return false
}

export function matchTodopelotaEvent(
  match: Match,
  evento: TodopelotaEvent,
): { matched: boolean; channels: TodopelotaChannel[] } {
  const kickoffDate = new Date(match.kickoff)
  if (Number.isNaN(kickoffDate.getTime())) return { matched: false, channels: [] }

  const hoursFromNow = Math.abs(Date.now() - kickoffDate.getTime()) / (1000 * 60 * 60)
  if (hoursFromNow > 24) return { matched: false, channels: [] }

  const tpTeams = extractTeamsFromTodopelotaTitle(evento.titulo)
  if (!tpTeams) return { matched: false, channels: [] }

  const appHome = normalizeTeamName(match.homeTeam.name)
  const appAway = normalizeTeamName(match.awayTeam.name)
  const appHomeTokens = tokenizeTeamName(match.homeTeam.name)
  const appAwayTokens = tokenizeTeamName(match.awayTeam.name)

  const exactDirect = appHome === tpTeams.home && appAway === tpTeams.away
  const exactSwapped = appHome === tpTeams.away && appAway === tpTeams.home

  const fuzzyDirect =
    teamNamesMatch(appHome, appHomeTokens, tpTeams.home, tpTeams.homeTokens) &&
    teamNamesMatch(appAway, appAwayTokens, tpTeams.away, tpTeams.awayTokens)

  const fuzzySwapped =
    teamNamesMatch(appHome, appHomeTokens, tpTeams.away, tpTeams.awayTokens) &&
    teamNamesMatch(appAway, appAwayTokens, tpTeams.home, tpTeams.homeTokens)

  if (!exactDirect && !exactSwapped && !fuzzyDirect && !fuzzySwapped) {
    return { matched: false, channels: [] }
  }

  if (/^\d{1,2}:\d{2}$/.test(evento.hora.trim())) {
    const [tpHour, tpMin] = evento.hora.trim().split(':').map(Number)
    if (tpHour > 23 || tpMin > 59) return { matched: false, channels: [] }

    const eventDate = new Date(kickoffDate.getTime() + 60 * 60 * 1000)
    const eventTimestamp =
      Date.UTC(
        eventDate.getUTCFullYear(),
        eventDate.getUTCMonth(),
        eventDate.getUTCDate(),
        tpHour,
        tpMin,
      ) -
      60 * 60 * 1000
    const diffMin = Math.abs(kickoffDate.getTime() - eventTimestamp) / (1000 * 60)
    const tolerance = exactDirect || exactSwapped ? 90 : 60
    if (diffMin > tolerance) return { matched: false, channels: [] }
  }

  const sorted = sortChannels(evento.canales)
  return { matched: sorted.length > 0, channels: sorted }
}

function sortChannels(canales: TodopelotaChannel[]): TodopelotaChannel[] {
  if (!canales || canales.length === 0) return []

  return canales
    .map((c, i) => ({
      channel: c,
      score:
        (c.nombre.toLowerCase().includes('recomendado') ? 100 : 0) +
        (c.calidad?.includes('1080') ? 50 : 0) +
        (c.calidad?.includes('720') ? 25 : 0) +
        (canales.length - i),
    }))
    .sort((a, b) => b.score - a.score)
    .map((item) => item.channel)
}

export async function getTodopelotaChannelsForMatch(match: Match): Promise<TodopelotaChannel[]> {
  const [{ loadRealSpanishTvSchedule, findMatchInTvSchedule }, { resolveFreeToAirChannel }, events] =
    await Promise.all([
      import('@/lib/broadcasters'),
      import('./freeToAir'),
      fetchTodopelotaEvents(),
    ])

  const freeToAirChannels: TodopelotaChannel[] = []
  try {
    const schedule = await loadRealSpanishTvSchedule()
    const found = findMatchInTvSchedule(match.homeTeam.name, match.awayTeam.name, schedule)
    if (found) {
      for (const broadcaster of found) {
        if (!broadcaster.isFreeToAir || broadcaster.noTv) continue
        const channel = resolveFreeToAirChannel(broadcaster.channel)
        if (channel) freeToAirChannels.push(channel)
      }
    }
  } catch {
    // The TodoPelota fallback below remains available if the TV guide is unavailable.
  }

  let todoPelotaChannels: TodopelotaChannel[] = []
  for (const evento of events) {
    const { matched, channels } = matchTodopelotaEvent(match, evento)
    if (matched && channels.length > 0) {
      todoPelotaChannels = channels
      break
    }
  }

  const deduplicated = new Map<string, TodopelotaChannel>()
  for (const channel of [...freeToAirChannels, ...todoPelotaChannels]) {
    const key = `${normalizeTeamName(channel.nombre)}:${channel.url}:${channel.officialUrl ?? ''}`
    if (!deduplicated.has(key)) deduplicated.set(key, channel)
  }

  return [...deduplicated.values()]
}

export async function getTodopelotaChannelForMatch(match: Match): Promise<TodopelotaChannel | null> {
  const channels = await getTodopelotaChannelsForMatch(match)
  return channels[0] ?? null
}