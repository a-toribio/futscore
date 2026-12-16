import { describe, expect, it } from 'vitest'
import type { Match } from '@/types'
import { matchTodopelotaEvent } from '@/services/real/todopelota'

function createMatch(kickoff: string): Match {
  return {
    id: 'match-1',
    leagueId: 'league-1',
    homeTeam: { id: 'team-1', name: 'Real Madrid', shortName: 'RMA' },
    awayTeam: { id: 'team-2', name: 'Barcelona', shortName: 'BAR' },
    status: 'scheduled',
    kickoff,
    score: null,
  }
}

function createEvent(hora: string) {
  return {
    clase: 'ES',
    titulo: 'LaLiga: Real Madrid vs Barcelona',
    hora,
    canales: [{ nombre: 'Canal', calidad: '720p', url: '/eventos.html?r=abc' }],
  }
}

describe('matchTodopelotaEvent', () => {
  it('matches the event clock against the UTC+1 source time, not the device timezone', () => {
    const kickoff = new Date(Date.now() + 60 * 60 * 1000)
    const sourceClock = new Date(kickoff.getTime() + 60 * 60 * 1000)
    const hora = `${String(sourceClock.getUTCHours()).padStart(2, '0')}:${String(
      sourceClock.getUTCMinutes(),
    ).padStart(2, '0')}`

    expect(matchTodopelotaEvent(createMatch(kickoff.toISOString()), createEvent(hora)).matched).toBe(
      true,
    )
  })

  it('rejects events whose source clock is too far from kickoff', () => {
    const kickoff = new Date(Date.now() + 60 * 60 * 1000)
    const sourceClock = new Date(kickoff.getTime() + 6 * 60 * 60 * 1000)
    const hora = `${String(sourceClock.getUTCHours()).padStart(2, '0')}:${String(
      sourceClock.getUTCMinutes(),
    ).padStart(2, '0')}`

    expect(matchTodopelotaEvent(createMatch(kickoff.toISOString()), createEvent(hora)).matched).toBe(
      false,
    )
  })

  it('matches Saudi Pro League teams despite Arabic transliteration variants', () => {
    const kickoff = new Date(Date.now() + 60 * 60 * 1000)
    const sourceClock = new Date(kickoff.getTime() + 60 * 60 * 1000)
    const hora = `${String(sourceClock.getUTCHours()).padStart(2, '0')}:${String(
      sourceClock.getUTCMinutes(),
    ).padStart(2, '0')}`

    const saudiMatch: Match = {
      ...createMatch(kickoff.toISOString()),
      leagueId: 'ksa1',
      homeTeam: { id: 'team-1', name: 'Al Ahli', shortName: 'AHL' },
      awayTeam: { id: 'team-2', name: 'Al Ettifaq', shortName: 'ETT' },
    }
    const saudiEvent = {
      clase: 'ARA',
      titulo: 'Liga Profesional Saudí: Al-Ahli vs Al Ittifaq',
      hora,
      canales: [{ nombre: 'Canal', calidad: '720p', url: '/eventos.html?r=abc' }],
    }

    expect(matchTodopelotaEvent(saudiMatch, saudiEvent).matched).toBe(true)
  })
})
