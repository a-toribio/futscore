import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Match, Player, SearchResult, SquadPlayer, Team } from '@/types'
import { NavigationContext, type NavigationApi } from './navigationContext'
import { getUrlForStack, type NavEntry } from './navigationUrls'

const SearchModal = lazy(() =>
  import('@/features/search/SearchModal').then((m) => ({ default: m.SearchModal })),
)

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<NavEntry[]>([])
  const activePageIndex = stack.reduce(
    (index, entry, currentIndex) => (entry.type === 'search' ? index : currentIndex),
    -1,
  )
  const hasModalOnTop = stack.length > activePageIndex + 1

  // Sincronización con la History API del navegador y Capacitor (Android)
  useEffect(() => {
    if (!history.state || !history.state.__futscore) {
      history.replaceState({ __futscore: true, depth: 0 }, '', window.location.pathname + window.location.search)
    }

    function handlePopState(e: PopStateEvent) {
      const depth = e.state && typeof e.state.depth === 'number' ? e.state.depth : 0
      setStack((prev) => (depth < prev.length ? prev.slice(0, depth) : prev))
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  // Bloquea el scroll del contenido solo cuando hay una vista superpuesta.
  useEffect(() => {
    if (hasModalOnTop) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [hasModalOnTop])

  // Cierre de la vista superior delegando a history.back()
  const closeTop = useCallback(() => {
    if (stack.length > 0) {
      history.back()
    }
  }, [stack.length])

  const goHome = useCallback(() => {
    history.replaceState({ __futscore: true, depth: 0 }, '', '/')
    setStack([])
  }, [])

  // Apertura de una nueva vista en la pila
  const pushEntry = useCallback((entry: NavEntry) => {
    setStack((prev) => {
      // Si venimos del buscador, sustituir la entrada del buscador por la nueva
      const replacesSearch = prev.some((item) => item.type === 'search')
      const base = prev.filter((e) => e.type !== 'search')
      const next = [...base, entry]
      const url = getUrlForStack(next)
      const state = { __futscore: true, depth: next.length }
      if (replacesSearch) {
        history.replaceState(state, '', url)
      } else {
        history.pushState(state, '', url)
      }
      return next
    })
  }, [])

  const openMatch = useCallback(
    (match: Match) => {
      pushEntry({ type: 'match', match })
    },
    [pushEntry],
  )

  const openLeague = useCallback(
    (leagueId: string, highlightTeamIds: string[] = []) => {
      pushEntry({ type: 'league', leagueId, highlightTeamIds })
    },
    [pushEntry],
  )

  const openTeam = useCallback(
    (team: Team, leagueId?: string) => {
      pushEntry({ type: 'team', teamRef: { team, leagueId } })
    },
    [pushEntry],
  )

  const openPlayer = useCallback(
    (
      player:
        | Player
        | SquadPlayer
        | { id?: string; name: string; jersey?: string; position?: string; photoUrl?: string },
      team?: Team,
      leagueId?: string,
    ) => {
      pushEntry({ type: 'player', playerRef: { player, team, leagueId } })
    },
    [pushEntry],
  )

  const openSearch = useCallback(() => {
    setStack((prev) => {
      if (prev.some((e) => e.type === 'search')) return prev
      const next: NavEntry[] = [...prev, { type: 'search' }]
      const url = getUrlForStack(next)
      history.pushState({ __futscore: true, depth: next.length }, '', url)
      return next
    })
  }, [])

  const api = useMemo<NavigationApi>(
    () => ({ navigationStack: stack, activePageIndex, closeTop, goHome, openMatch, openLeague, openTeam, openPlayer, openSearch }),
    [stack, activePageIndex, closeTop, goHome, openMatch, openLeague, openTeam, openPlayer, openSearch],
  )

  const handleSearchSelect = (result: SearchResult) => {
    if (result.kind === 'league') api.openLeague(result.id)
    else if (result.kind === 'player') api.openPlayer(result.ref.player, result.ref.team, result.ref.leagueId)
    else api.openTeam(result.ref.team, result.ref.leagueId)
  }

  return (
    <NavigationContext.Provider value={api}>
      {children}

      <Suspense fallback={null}>
        {stack.map((entry, index) => {
          const isTop = index === stack.length - 1
          const zIndex = 50 + index
          const handleClose = isTop ? closeTop : () => {}

          switch (entry.type) {
            case 'search':
              return (
                <div key={`search-${index}`} style={{ position: 'relative', zIndex }}>
                  <SearchModal open onClose={handleClose} onSelect={handleSearchSelect} />
                </div>
              )
            default:
              return null
          }
        })}
      </Suspense>
    </NavigationContext.Provider>
  )
}
