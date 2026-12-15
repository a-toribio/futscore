import type { TodopelotaChannel } from './todopelota'

export interface FreeToAirChannel {
  aliases: string[]
  nombre: string
  url?: string
  officialUrl: string
  calidad: string
}

export const FREE_TO_AIR_CHANNELS: readonly FreeToAirChannel[] = [
  {
    aliases: ['la 1', 'la1', 'tve', 'rtve'],
    nombre: 'La 1',
    officialUrl: 'https://www.rtve.es/play/videos/directo/canales-lineales/la-1/',
    calidad: '1080p · Abierto',
  },
  {
    aliases: ['teledeporte', 'tdp'],
    nombre: 'Teledeporte',
    officialUrl: 'https://www.rtve.es/play/videos/directo/canales-lineales/tdp/',
    calidad: '1080p · Abierto',
  },
  {
    aliases: ['esport3'],
    nombre: 'Esport3',
    url: 'https://directes-tv-int.3catdirectes.cat/live-content/esport3-hls/master.m3u8',
    officialUrl: 'https://www.3cat.cat/3cat/directes/esport3/',
    calidad: '1080p · Abierto',
  },
  {
    aliases: ['tv3'],
    nombre: 'TV3',
    officialUrl: 'https://www.3cat.cat/3cat/directes/tv3/?embed=true',
    calidad: 'Abierto',
  },
  {
    aliases: ['etb', 'etb1', 'eitb'],
    nombre: 'ETB1',
    url: 'https://multimedia.eitb.eus/live-content/etb1hd-hls/master.m3u8',
    officialUrl: 'https://www.eitb.eus/es/television/',
    calidad: '1080p · Abierto',
  },
  {
    aliases: ['aragón tv', 'aragontv', 'aragon tv'],
    nombre: 'Aragón TV',
    officialUrl: 'https://www.aragonplay.es/aragontelevision',
    calidad: 'Abierto',
  },
  {
    aliases: ['telemadrid'],
    nombre: 'Telemadrid',
    officialUrl: 'https://www.telemadrid.es/emision-en-directo/',
    calidad: 'Abierto',
  },
  {
    aliases: ['canal sur'],
    nombre: 'Canal Sur',
    officialUrl: 'https://www.canalsurmas.es/',
    calidad: 'Abierto',
  },
  {
    aliases: ['la 7', 'la7', 'la 7 murcia'],
    nombre: 'La 7 Murcia',
    officialUrl: 'https://la7tv.es/',
    calidad: 'Abierto',
  },
  {
    aliases: ['cmm', 'castilla la mancha media'],
    nombre: 'CMM',
    officialUrl: 'https://www.cmmedia.es/play/en-directo',
    calidad: 'Abierto',
  },
  {
    aliases: ['ib3'],
    nombre: 'IB3',
    officialUrl: 'https://ib3.org/directe',
    calidad: 'Abierto',
  },
  {
    aliases: ['tvg', 'galicia tv'],
    nombre: 'TVG',
    officialUrl: 'https://www.agalega.gal/videos/category/11998-directos',
    calidad: 'Abierto',
  },
  {
    aliases: ['g2', 'tvg2'],
    nombre: 'G2',
    officialUrl: 'https://www.agalega.gal/videos/category/11998-directos',
    calidad: 'Abierto',
  },
  {
    aliases: ['tv canaria', 'televisión canaria', 'rtvc'],
    nombre: 'TV Canaria',
    officialUrl: 'https://rtvc.es/',
    calidad: 'Abierto',
  },
]

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function resolveFreeToAirChannel(channelName: string): TodopelotaChannel | null {
  const normalized = normalize(channelName)
  if (!normalized) return null

  const found = FREE_TO_AIR_CHANNELS.find((channel) =>
    channel.aliases.some((alias) => {
      const normalizedAlias = normalize(alias)
      return normalized === normalizedAlias || normalized.includes(normalizedAlias)
    }),
  )

  if (!found) return null

  return {
    nombre: found.nombre,
    calidad: found.calidad,
    url: found.url ?? '',
    isFta: true,
    officialUrl: found.officialUrl,
  }
}