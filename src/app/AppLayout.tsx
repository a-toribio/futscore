import { lazy, Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import { DataSourceBanner, DataSourceFooter } from '@/components/DataSourceBanner'
import { UpdateModal } from '@/components/UpdateModal'
import { LiveDot } from '@/components/ui/LiveDot'
import { SearchIcon } from '@/components/ui/SearchIcon'
import { NavigationProvider } from '@/features/navigation/NavigationProvider'
import { useAppNavigation } from '@/features/navigation/navigationContext'

const MatchDetailScreen = lazy(() =>
  import('@/features/match-detail/components/MatchDetailModal').then((m) => ({ default: m.MatchDetailModal })),
)
const TeamScreen = lazy(() =>
  import('@/features/teams/TeamModal').then((m) => ({ default: m.TeamModal })),
)
const PlayerScreen = lazy(() =>
  import('@/features/players/PlayerDetailModal').then((m) => ({ default: m.PlayerDetailModal })),
)
const LeagueScreen = lazy(() =>
  import('@/features/leagues/StandingsModal').then((m) => ({ default: m.StandingsModal })),
)

function SearchButton() {
  const { openSearch } = useAppNavigation()
  return (
    <button
      type="button"
      onClick={openSearch}
      aria-label="Buscar competiciones, clubes y futbolistas"
      title="Buscar competiciones, clubes y futbolistas"
      className="flex size-9 items-center justify-center rounded-full border border-border bg-surface text-fg-muted transition-colors hover:border-accent/50 hover:text-accent cursor-pointer"
    >
      <SearchIcon className="size-4.5" />
    </button>
  )
}

function AppShell() {
  const {
    navigationStack,
    activePageIndex,
    closeTop,
    goHome,
    openLeague,
    openMatch,
    openPlayer,
    openTeam,
  } = useAppNavigation()
  const hasActivePage = activePageIndex >= 0

  return (
    <>
      <div className="app-viewport mx-auto flex w-full max-w-3xl flex-col">
        <header className="sticky top-0 z-10 border-b border-border bg-canvas/90 backdrop-blur">
          <div className="flex items-center justify-between gap-2 px-4 py-3">
            <h1 className="text-lg font-bold tracking-tight">
              <button
                type="button"
                onClick={goHome}
                aria-label="Ir a la página principal"
                title="Ir a la página principal"
                className="flex items-center gap-2 rounded-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                <LiveDot />
                <span>
                  Fut<span className="text-accent">Score</span>
                </span>
              </button>
            </h1>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-fg-muted">
                <LiveDot className="size-1.5" />
                <span className="text-fg-subtle">Resultados en vivo</span>
              </div>
              <SearchButton />
            </div>
          </div>
          <DataSourceBanner />
        </header>
        <main className="flex-1 px-4 py-4">
          <div hidden={hasActivePage}>
            <Outlet />
          </div>
          {navigationStack.map((entry, index) => {
            if (entry.type === 'search') return null

            const isActive = index === activePageIndex
            const isTop = isActive && index === navigationStack.length - 1
            const onClose = isTop ? closeTop : () => {}
            const key = `${entry.type}-${index}`

            return (
              <div key={key} hidden={!isActive}>
                <Suspense fallback={null}>
                  {entry.type === 'match' && entry.match ? (
                    <MatchDetailScreen
                      match={entry.match}
                      onClose={onClose}
                      onOpenStandings={openLeague}
                      onOpenTeam={openTeam}
                      onOpenPlayer={(player, team) => openPlayer(player, team, entry.match!.leagueId)}
                    />
                  ) : entry.type === 'team' && entry.teamRef ? (
                    <TeamScreen
                      teamRef={entry.teamRef}
                      onClose={onClose}
                      onSelectMatch={openMatch}
                      onSelectPlayer={(player) =>
                        openPlayer(player, entry.teamRef!.team, entry.teamRef!.leagueId)
                      }
                      onOpenTeam={openTeam}
                      onOpenLeague={openLeague}
                    />
                  ) : entry.type === 'player' && entry.playerRef ? (
                    <PlayerScreen
                      playerRef={entry.playerRef}
                      onClose={onClose}
                      onOpenTeam={openTeam}
                    />
                  ) : entry.type === 'league' && entry.leagueId ? (
                    <LeagueScreen
                      openLeagueId={entry.leagueId}
                      highlightTeamIds={entry.highlightTeamIds}
                      onClose={onClose}
                      onSelectMatch={openMatch}
                      onOpenTeam={openTeam}
                    />
                  ) : null}
                </Suspense>
              </div>
            )
          })}
        </main>
        <DataSourceFooter />
      </div>
      <UpdateModal />
    </>
  )
}

export function AppLayout() {
  return (
    <NavigationProvider>
      <AppShell />
    </NavigationProvider>
  )
}
