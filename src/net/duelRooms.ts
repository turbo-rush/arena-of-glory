import { DuelWebSocketTransport } from './duelTransport'

export type CreatedDuelRoom = {
  roomCode: string
  websocketUrl: string
}

function serverBaseUrl(): string {
  const configured = import.meta.env.VITE_DUEL_SERVER_URL
  if (!configured) throw new Error('Online duels are not configured yet')
  return configured.replace(/\/$/, '')
}

/** Creates a private room on the Cloudflare room service. */
export async function createDuelRoom(authTicket: string): Promise<CreatedDuelRoom> {
  const response = await fetch(serverBaseUrl() + '/api/rooms', { method: 'POST', headers: { authorization: 'Bearer ' + authTicket } })
  if (!response.ok) throw new Error('Could not create a duel room')
  const data: unknown = await response.json()
  if (!data || typeof data !== 'object' ||
      typeof (data as CreatedDuelRoom).roomCode !== 'string' ||
      typeof (data as CreatedDuelRoom).websocketUrl !== 'string') {
    throw new Error('Duel server returned an invalid room response')
  }
  return data as CreatedDuelRoom
}

/** Builds a WebSocket URL for joining an existing private room. */
export function duelRoomWebSocketUrl(roomCode: string, displayName: string): string {
  const code = roomCode.trim().toUpperCase()
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) throw new Error('Enter a valid six-character room code')
  const url = new URL(serverBaseUrl() + '/api/rooms/' + code + '/ws')
  url.searchParams.set('name', displayName.trim().slice(0, 20) || 'PLAYER')
  return url.toString()
}

export async function authenticateTelegram(): Promise<{ ticket: string; displayName: string }> {
  const telegram = (window as Window & { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp
  const initData = telegram?.initData ?? ''
  if (!initData) throw new Error('Открой игру через Telegram, чтобы создать или присоединиться к онлайн-дуэли.')
  const response = await fetch(serverBaseUrl() + '/api/auth/telegram', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData }) })
  const data = await response.json() as { ticket?: string; displayName?: string; message?: string }
  if (!response.ok || !data.ticket) throw new Error(data.message || 'Не удалось подтвердить аккаунт Telegram. Перезапусти Mini App.')
  return { ticket: data.ticket, displayName: data.displayName || 'PLAYER' }
}

export function createDuelTransport(websocketUrl: string): DuelWebSocketTransport {
  return new DuelWebSocketTransport(websocketUrl)
}
