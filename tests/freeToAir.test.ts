import { describe, expect, it } from 'vitest'
import { resolveFreeToAirChannel } from '@/services/real/freeToAir'

describe('free-to-air channel catalog', () => {
  it('resuelve señales HLS y enlaces oficiales sin marcar DRM como reproducible', () => {
    expect(resolveFreeToAirChannel('La 1 TVE')?.url).toBe('')
    expect(resolveFreeToAirChannel('La 1 TVE')?.officialUrl).toContain('rtve.es')
    expect(resolveFreeToAirChannel('Teledeporte')?.url).toBe('')
    expect(resolveFreeToAirChannel('Esport3')?.url).toContain('.m3u8')
    expect(resolveFreeToAirChannel('TV3 (Cataluña)')?.officialUrl).toBe(
      'https://www.3cat.cat/3cat/directes/tv3/?embed=true',
    )
  })

  it('usa enlaces oficiales como fallback sin inventar una URL HLS', () => {
    const telemadrid = resolveFreeToAirChannel('Telemadrid')
    expect(telemadrid?.url).toBe('')
    expect(telemadrid?.officialUrl).toBe('https://www.telemadrid.es/emision-en-directo/')

    expect(resolveFreeToAirChannel('M+ LALIGA')).toBeNull()
  })
})
