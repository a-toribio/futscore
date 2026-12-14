import { fetchJson, ProviderError, type FetchFn } from '@/services/errors'
import { leagueCatalog } from '@/services/leagueCatalog'
import type { MatchesProvider } from '@/services/matchesProvider'
import type { LeagueStandings, LivePhase, Match, StandingRow } from '@/types'
import { createRealProvider, deriveShortName } from './createRealProvider'

interface ApiFootballFixture {
  fixture?: { id?: number; date?: string; status?: { short?: string; elapsed?: number | null } }
  league?: { id?: number }
  teams?: {
    home?: { id?: number; name?: string; logo?: string }
    away?: { id?: number; name?: string; logo?: string }
  }
  goals?: { home?: number | null; away?: number | null }
}
interface ApiFootballResponse {
  errors?: unknown[] | Record<string, string>
  response?: ApiFootballFixture[]
}

interface ApiFootballStanding {
  rank?: number
  team?: { id?: number; name?: string; logo?: string }
  points?: number
  goalsDiff?: number
  all?: {
    played?: number
    win?: number
    draw?: number
    lose?: number
    goals?: { for?: number; against?: number }
  }
}

interface ApiFootballStandingsResponse {
  errors?: unknown[] | Record<string, string>
  response?: {
    league?: { season?: number; standings?: ApiFootballStanding[][] }
  }[]
}

interface ApiFootballEnvelope<T> {
  errors?: unknown[] | Record<string, string>
  response?: T[]
}

function getApiFootballResponse<T>(data: ApiFootballEnvelope<T>): T[] {
  const errors = data.errors
  const hasErrors = Array.isArray(errors) ? errors.length > 0 : errors && Object.keys(errors).length > 0
  if (hasErrors) {
    const text = JSON.stringify(errors)
    throw new ProviderError(/request|limit|rate/i.test(text) ? 'quota' : 'http', `API-Football: ${text}`)
  }
  if (!Array.isArray(data.response)) throw new ProviderError('schema', 'API-Football: respuesta inesperada')
  return data.response
}

const SCHEDULED = new Set(['TBD', 'NS'])
const FINISHED = new Set(['FT', 'AET', 'PEN'])
const LIVE = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE'])

/** Convierte un partido de API-Football en `Match`; `null` si no aplica (aplazado, cancelado…). */
export function mapApiFootballFixture(item: ApiFootballFixture): Match | null {
  const leagueId = leagueCatalog.find((l) => l.sources.apiFootball === item.league?.id)?.id
  const short = item.fixture?.status?.short
  const { home, away } = item.teams ?? {}
  if (!leagueId || !item.fixture?.id || !item.fixture.date || !short || !home?.name || !away?.name) return null

  const team = (t: { id?: number; name?: string; logo?: string }) => ({
    id: `apif-${t.id ?? t.name}`,
    name: t.name ?? 'Equipo',
    shortName: deriveShortName(t.name ?? ''),
    logoUrl: t.logo,
  })
  const base = {
    id: `apif-${item.fixture.id}`,
    leagueId,
    homeTeam: team(home),
    awayTeam: team(away),
    kickoff: new Date(item.fixture.date).toISOString(),
  }
  const score = { home: item.goals?.home ?? 0, away: item.goals?.away ?? 0 }

  if (SCHEDULED.has(short)) return { ...base, status: 'scheduled', score: null }
  if (FINISHED.has(short)) return { ...base, status: 'finished', score }
  if (LIVE.has(short)) {
    const elapsed = Math.max(1, item.fixture.status?.elapsed ?? 1)
    const phase: LivePhase =
      short === 'HT' || short === 'BT' ? 'half_time' : short === '2H' ? 'second_half' : short === '1H' ? 'first_half' : elapsed > 90 ? 'extra_time' : elapsed > 45 ? 'second_half' : 'first_half'
    return { ...base, status: 'live', score, phase, minute: phase === 'half_time' ? 45 : elapsed }
  }
  return null // PST, CANC, ABD, SUSP, INT, AWD, WO…
}

export interface ApiFootballFetchOptions {
  baseUrl?: string
  fetchFn?: FetchFn
  timezone?: string
}

interface ApiFootballLeagueSchedule {
  pastMatches: Match[]
  upcomingMatches: Match[]
}

const leagueScheduleCache = new Map<string, { at: number; promise: Promise<ApiFootballLeagueSchedule> }>()

export async function fetchApiFootballLeagueMatches(
  leagueId: string,
  {
    baseUrl = '/api/apifootball',
    fetchFn = fetch,
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  }: ApiFootballFetchOptions = {},
): Promise<ApiFootballLeagueSchedule> {
  const entry = leagueCatalog.find((league) => league.id === leagueId)
  const sourceId = entry?.sources.apiFootball
  if (!entry || sourceId === undefined) {
    throw new ProviderError('schema', `API-Football no tiene configurada la competición ${leagueId}`)
  }

  const season = new Date().getFullYear()
  const cacheKey = `${baseUrl}:${timezone}:${leagueId}:${season}`
  const now = Date.now()
  const hit = leagueScheduleCache.get(cacheKey)
  if (hit && now - hit.at < 30 * 60_000) return hit.promise

  const load = async (): Promise<ApiFootballLeagueSchedule> => {
    const url = `${baseUrl}/fixtures?league=${sourceId}&season=${season}&timezone=${encodeURIComponent(timezone)}`
    const fixtures = getApiFootballResponse(await fetchJson<ApiFootballResponse>(url, fetchFn))
    const matches = fixtures
      .map(mapApiFootballFixture)
      .filter((match): match is Match => match?.leagueId === leagueId)
    return {
      pastMatches: matches
        .filter((match) => match.status === 'finished')
        .sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff)),
      upcomingMatches: matches
        .filter((match) => match.status !== 'finished')
        .sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff)),
    }
  }

  const promise = load()
  leagueScheduleCache.set(cacheKey, { at: now, promise })
  promise.catch(() => {
    if (leagueScheduleCache.get(cacheKey)?.promise === promise) leagueScheduleCache.delete(cacheKey)
  })
  return promise
}

const standingsCache = new Map<string, { at: number; promise: Promise<LeagueStandings> }>()

export async function fetchApiFootballStandings(
  leagueId: string,
  {
    baseUrl = '/api/apifootball',
    fetchFn = fetch,
  }: ApiFootballFetchOptions = {},
): Promise<LeagueStandings> {
  const entry = leagueCatalog.find((league) => league.id === leagueId)
  const sourceId = entry?.sources.apiFootball
  if (!entry || sourceId === undefined) {
    throw new ProviderError('schema', `API-Football no tiene configurada la competición ${leagueId}`)
  }

  const season = new Date().getFullYear()
  const cacheKey = `${baseUrl}:${leagueId}:${season}`
  const now = Date.now()
  const hit = standingsCache.get(cacheKey)
  if (hit && now - hit.at < 2 * 60_000) return hit.promise

  const load = async (): Promise<LeagueStandings> => {
    const data = await fetchJson<ApiFootballStandingsResponse>(
      `${baseUrl}/standings?league=${sourceId}&season=${season}`,
      fetchFn,
    )
    const response = getApiFootballResponse(data)
    const sourceRows = response[0]?.league?.standings?.flat() ?? []
    const rows: StandingRow[] = sourceRows.flatMap((row, index) => {
      if (!row.team?.name) return []
      const goalsFor = row.all?.goals?.for ?? 0
      const goalsAgainst = row.all?.goals?.against ?? 0
      return [{
        rank: row.rank ?? index + 1,
        team: {
          id: `apif-${row.team.id ?? row.team.name}`,
          name: row.team.name,
          shortName: deriveShortName(row.team.name),
          logoUrl: row.team.logo,
        },
        played: row.all?.played ?? 0,
        wins: row.all?.win ?? 0,
        draws: row.all?.draw ?? 0,
        losses: row.all?.lose ?? 0,
        goalsFor,
        goalsAgainst,
        goalDiff: String(row.goalsDiff ?? goalsFor - goalsAgainst),
        points: row.points ?? 0,
        zone: 'none',
      }]
    })
    if (rows.length === 0) throw new ProviderError('schema', `API-Football: clasificación vacía para ${entry.name}`)
    return {
      leagueId,
      leagueName: entry.name,
      seasonName: String(response[0]?.league?.season ?? season),
      rows,
    }
  }

  const promise = load()
  standingsCache.set(cacheKey, { at: now, promise })
  promise.catch(() => {
    if (standingsCache.get(cacheKey)?.promise === promise) standingsCache.delete(cacheKey)
  })
  return promise
}

export interface ApiFootballProviderOptions {
  baseUrl?: string
  fetchFn?: FetchFn
  now?: () => Date
  timezone?: string
  todayCacheTtlMs?: number
}

export function createApiFootballProvider({
  baseUrl = '/api/apifootball',
  fetchFn,
  now,
  timezone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  todayCacheTtlMs = 5 * 60_000,
}: ApiFootballProviderOptions = {}): MatchesProvider {
  const supported = new Set(
    leagueCatalog
      .map((l) => l.sources.apiFootball)
      .filter((x): x is number => typeof x === 'number'),
  )

  return createRealProvider({
    name: 'API-Football',
    liveRefetchMs: 60_000,
    // Plan gratuito: 100 peticiones/día → caché generosa (1 petición por día consultado).
    ttlMs: { today: todayCacheTtlMs, other: 30 * 60_000 },
    now,
    async fetchMatches(date) {
      const url = `${baseUrl}/fixtures?date=${date}&timezone=${encodeURIComponent(timezone)}`
      const data = await fetchJson<ApiFootballResponse>(url, fetchFn)

      return getApiFootballResponse(data)
        .filter((f) => f.league?.id !== undefined && supported.has(f.league.id))
        .map(mapApiFootballFixture)
        .filter((m): m is Match => m !== null)
    },
  })
}
