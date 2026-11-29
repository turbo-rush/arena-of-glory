export interface Env {
  DUEL_ROOMS: DurableObjectNamespace
  TELEGRAM_BOT_TOKEN?: string
}

type TelegramIdentity = { userId: string; displayName: string; exp: number }
function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}
function base64UrlToBytes(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/")
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4))
  return Uint8Array.from(binary, char => char.charCodeAt(0))
}
async function telegramSigningKey(botToken: string): Promise<CryptoKey> {
  const encoder = new TextEncoder()
  const baseKey = await crypto.subtle.importKey("raw", encoder.encode("WebAppData"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const secret = await crypto.subtle.sign("HMAC", baseKey, encoder.encode(botToken))
  return crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"])
}
async function verifyTelegramInitData(initData: string, botToken: string): Promise<{ userId: string; displayName: string } | null> {
  if (!initData || initData.length > 8192) return null
  const params = new URLSearchParams(initData)
  const suppliedHash = params.get("hash") ?? ""
  const authDate = Number(params.get("auth_date"))
  const userRaw = params.get("user")
  if (!/^[a-f0-9]{64}$/i.test(suppliedHash) || !Number.isFinite(authDate) || Date.now() / 1000 - authDate > 86400 || authDate - Date.now() / 1000 > 60 || !userRaw) return null
  params.delete("hash")
  const dataCheckString = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => key + "=" + value).join("\n")
  const key = await telegramSigningKey(botToken)
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(dataCheckString)))
  const expected = [...signature].map(byte => byte.toString(16).padStart(2, "0")).join("")
  let mismatch = expected.length ^ suppliedHash.length
  for (let i = 0; i < Math.min(expected.length, suppliedHash.length); i++) mismatch |= expected.charCodeAt(i) ^ suppliedHash.toLowerCase().charCodeAt(i)
  if (mismatch !== 0) return null
  try {
    const user = JSON.parse(userRaw) as { id?: number; first_name?: string; last_name?: string; username?: string }
    if (!Number.isSafeInteger(user.id) || Number(user.id) <= 0) return null
    const displayName = [user.first_name, user.last_name].filter(Boolean).join(" ").slice(0, 20) || user.username?.slice(0, 20) || "PLAYER"
    return { userId: String(user.id), displayName }
  } catch { return null }
}
async function issueTelegramTicket(identity: { userId: string; displayName: string }, botToken: string): Promise<string> {
  const payload = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ ...identity, exp: Math.floor(Date.now() / 1000) + 600 })))
  const key = await telegramSigningKey(botToken)
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))
  return payload + "." + bytesToBase64Url(new Uint8Array(signature))
}
async function verifyTelegramTicket(ticket: string, botToken: string): Promise<TelegramIdentity | null> {
  if (!ticket || ticket.length > 2048) return null
  const [payload, signature, extra] = ticket.split(".")
  if (!payload || !signature || extra) return null
  try {
    const key = await telegramSigningKey(botToken)
    const valid = await crypto.subtle.verify("HMAC", key, base64UrlToBytes(signature), new TextEncoder().encode(payload))
    if (!valid) return null
    const identity = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload))) as TelegramIdentity
    if (!identity.userId || typeof identity.userId !== "string" || !identity.exp || identity.exp < Date.now() / 1000 || typeof identity.displayName !== "string") return null
    return identity
  } catch { return null }
}


const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

function makeRoomCode(): string {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, value => CODE_ALPHABET[value % CODE_ALPHABET.length]).join("")
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type, authorization",
    },
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type, authorization",
      "access-control-max-age": "86400",
    } })
    if (url.pathname === "/api/auth/telegram" && request.method === "POST") {
      if (!env.TELEGRAM_BOT_TOKEN) return json({ error: "telegram_auth_not_configured" }, 503)
      let body: { initData?: unknown }
      try { body = await request.json() as { initData?: unknown } } catch { return json({ error: "invalid_request" }, 400) }
      if (typeof body.initData !== "string") return json({ error: "missing_init_data" }, 400)
      const identity = await verifyTelegramInitData(body.initData, env.TELEGRAM_BOT_TOKEN)
      if (!identity) return json({ error: "telegram_auth_invalid", message: "Open the game inside Telegram and try again." }, 401)
      const ticket = await issueTelegramTicket(identity, env.TELEGRAM_BOT_TOKEN)
      return json({ ticket, userId: identity.userId, displayName: identity.displayName, expiresIn: 600 })
    }

    if (url.pathname === "/api/rooms" && request.method === "POST") {
      if (!env.TELEGRAM_BOT_TOKEN) return json({ error: "telegram_auth_not_configured" }, 503)
      const ticket = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "")
      const identity = await verifyTelegramTicket(ticket, env.TELEGRAM_BOT_TOKEN)
      if (!identity) return json({ error: "telegram_auth_required", message: "Telegram identity verification is required." }, 401)
      let code = ""
      let stub: DurableObjectStub | undefined
      for (let attempt = 0; attempt < 5; attempt++) {
        code = makeRoomCode()
        const id = env.DUEL_ROOMS.idFromName(code)
        stub = env.DUEL_ROOMS.get(id)
        const created = await stub.fetch("https://duel.internal/internal/create", { method: "POST" })
        if (created.status === 201) break
        stub = undefined
      }
      if (!stub) return json({ error: "room_creation_failed" }, 503)
      const origin = url.origin.replace(/^http/, "ws")
      return json({ roomCode: code, websocketUrl: origin + "/api/rooms/" + code + "/ws" }, 201)
    }

    const match = url.pathname.match(/^\/api\/rooms\/([A-HJ-NP-Z2-9]{6})\/ws$/)
    if (match && request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      if (!env.TELEGRAM_BOT_TOKEN) return json({ error: "telegram_auth_not_configured" }, 503)
      const identity = await verifyTelegramTicket(url.searchParams.get("auth") ?? "", env.TELEGRAM_BOT_TOKEN)
      if (!identity) return json({ error: "telegram_auth_required", message: "Open the game inside Telegram to join this duel." }, 401)
      const id = env.DUEL_ROOMS.idFromName(match[1])
      const target = new URL("https://duel.internal/ws")
      target.searchParams.set("roomCode", match[1])
      target.searchParams.set("name", identity.displayName)
      target.searchParams.set("telegramUserId", identity.userId)
      const resumeToken = url.searchParams.get("resumeToken")
      if (resumeToken) target.searchParams.set("resumeToken", resumeToken)
      return env.DUEL_ROOMS.get(id).fetch(new Request(target.toString(), request))
    }
    return json({ error: "not_found" }, 404)
  },
}

type WeaponId = "pistol" | "rifle" | "shotgun" | "sniper"
type AmmoState = Record<WeaponId, number>
const MAGAZINES: AmmoState = { pistol: 12, rifle: 30, shotgun: 6, sniper: 5 }
const RESERVES: AmmoState = { pistol: 48, rifle: 120, shotgun: 30, sniper: 20 }
type Player = { id: string; telegramUserId: string; name: string; ready: boolean; socket: WebSocket | null; resumeToken: string; slot: 1 | 2; x: number; z: number; yaw: number; pitch: number; health: number; roundWins: number; shotTimes: Partial<Record<WeaponId, number>>; lastShotId: number; lastInputSeq: number; lastInputAt: number; weapon: WeaponId; ammo: AmmoState; reserve: AmmoState; reloadUntil: number }

type ArenaBox = { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number }

// World-space bounds for the four rooftop HVAC units. Keep these aligned with
// RooftopArena.addEquipment so cover blocks server-validated shots as well.
const ARENA_COVER: ArenaBox[] = [
  { minX: -8.65, minY: 0, minZ: 2.45, maxX: -5.55, maxY: 1.55, maxZ: 4.55 },
  { minX: 4.55, minY: 0, minZ: 12.75, maxX: 7.65, maxY: 1.55, maxZ: 14.85 },
  { minX: -7.55, minY: 0, minZ: -18.85, maxX: -4.45, maxY: 1.55, maxZ: -16.75 },
  { minX: 4.45, minY: 0, minZ: -26.25, maxX: 7.55, maxY: 1.55, maxZ: -24.15 },
]

function rayBoxDistance(origin: [number, number, number], direction: [number, number, number], box: ArenaBox): number | null {
  let near = 0
  let far = Number.POSITIVE_INFINITY
  const mins = [box.minX, box.minY, box.minZ]
  const maxs = [box.maxX, box.maxY, box.maxZ]
  for (let axis = 0; axis < 3; axis++) {
    const o = origin[axis]
    const d = direction[axis]
    if (Math.abs(d) < 1e-8) {
      if (o < mins[axis] || o > maxs[axis]) return null
      continue
    }
    const first = (mins[axis] - o) / d
    const second = (maxs[axis] - o) / d
    near = Math.max(near, Math.min(first, second))
    far = Math.min(far, Math.max(first, second))
    if (far < near) return null
  }
  return far >= 0 ? Math.max(0, near) : null
}

function isInsideCover(x: number, worldZ: number, radius = 0.42): boolean {
  return ARENA_COVER.some(box =>
    x > box.minX - radius && x < box.maxX + radius &&
    worldZ > box.minZ - radius && worldZ < box.maxZ + radius
  )
}

function raySphereDistance(origin: [number, number, number], direction: [number, number, number], center: [number, number, number], radius: number): number | null {
  const ox = origin[0] - center[0]
  const oy = origin[1] - center[1]
  const oz = origin[2] - center[2]
  const b = ox * direction[0] + oy * direction[1] + oz * direction[2]
  const c = ox * ox + oy * oy + oz * oz - radius * radius
  const discriminant = b * b - c
  if (discriminant < 0) return null
  const near = -b - Math.sqrt(discriminant)
  const far = -b + Math.sqrt(discriminant)
  return near >= 0 ? near : far >= 0 ? far : null
}

export class DuelRoom {
  private players = new Map<string, Player>()
  private phase: "waiting" | "ready" | "fighting" | "round_break" | "finished" = "waiting"
  private roomCode = ""
  private arenaId = "skyline-golden-hour"
  private matchEndsAt = 0
  private matchDurationSeconds = 300

  constructor(private readonly state: DurableObjectState, private readonly env: Env) {}

  async fetch(request: Request): Promise<Response> {
    this.restorePlayers()
    await this.restorePendingPlayers()
    this.arenaId = await this.state.storage.get<string>("arenaId") ?? this.arenaId
    this.matchEndsAt = await this.state.storage.get<number>("matchEndsAt") ?? this.matchEndsAt
    this.matchDurationSeconds = await this.state.storage.get<number>("matchDurationSeconds") ?? this.matchDurationSeconds
    const url = new URL(request.url)
    if (url.pathname === "/internal/create" && request.method === "POST") {
      if (await this.state.storage.get<boolean>("created")) return json({ error: "exists" }, 409)
      this.roomCode = url.searchParams.get("roomCode") ?? ""
      await this.state.storage.put({ created: true, createdAt: Date.now() })
      return json({ created: true }, 201)
    }
    if (url.pathname === "/ws") {
      const created = await this.state.storage.get<boolean>("created")
      if (!created) return json({ error: "room_not_found" }, 404)
      this.roomCode = url.searchParams.get("roomCode") ?? ""
      const requestedToken = url.searchParams.get("resumeToken")
      const telegramUserId = url.searchParams.get("telegramUserId") ?? ""
      let resumed: Record<string, any> | null = null
      if (requestedToken) {
        const saved = await this.state.storage.get<{ expiresAt: number; player: Record<string, any> }>("resume:" + requestedToken)
        if (!saved || saved.expiresAt < Date.now()) {
          await this.state.storage.delete("resume:" + requestedToken)
          return json({ error: "resume_expired", message: "The reconnect window has expired. Create or join a new room." }, 410)
        }
        if (saved.player.telegramUserId !== telegramUserId) return json({ error: "resume_identity_mismatch" }, 403)
        resumed = saved.player
        await this.state.storage.delete("resume:" + requestedToken)
      } else if (this.players.size >= 2) {
        return json({ error: "room_full" }, 409)
      } else if (!telegramUserId || [...this.players.values()].some(candidate => candidate.telegramUserId === telegramUserId)) {
        return json({ error: "already_in_room", message: "This Telegram account is already connected to this room." }, 409)
      }
      const pair = new WebSocketPair()
      const client = pair[0]
      const server = pair[1]
      this.state.acceptWebSocket(server)
      let player: Player
      if (resumed) {
        const resumeToken = crypto.randomUUID() + crypto.randomUUID()
        player = { ...resumed, id: String(resumed.playerId), lastInputAt: Number.isFinite(resumed.lastInputAt) ? Number(resumed.lastInputAt) : Date.now(), socket: server, resumeToken } as Player
        this.players.set(player.id, player)
        this.phase = await this.state.storage.get<typeof this.phase>("roomPhase") ?? this.phase
        server.serializeAttachment({ ...resumed, resumeToken })
        const resumeExpiry = Date.now() + 60_000
        const nextAlarm = this.matchEndsAt > Date.now() ? Math.min(resumeExpiry, this.matchEndsAt) : resumeExpiry
        await this.state.storage.setAlarm(nextAlarm)
        server.send(JSON.stringify({ type: "welcome", playerId: player.id, roomCode: this.roomCode, slot: player.slot, resumeToken, resumed: true }))
        this.sendResumeState(server, player)
      } else {
        const playerId = crypto.randomUUID()
        const slot = (this.players.size + 1) as 1 | 2
        const name = (url.searchParams.get("name") ?? (slot === 1 ? "PLAYER 1" : "PLAYER 2")).slice(0, 20)
        const resumeToken = crypto.randomUUID() + crypto.randomUUID()
        const ammo = { ...MAGAZINES }
        const reserve = { ...RESERVES }
        player = { id: playerId, telegramUserId, name, ready: false, socket: server, resumeToken, slot, x: 0, z: 5.3, yaw: Math.PI, pitch: 0, health: 200, roundWins: 0, shotTimes: {}, lastShotId: 0, lastInputSeq: 0, lastInputAt: Date.now(), weapon: "pistol", ammo, reserve, reloadUntil: 0 }
        this.players.set(playerId, player)
        server.serializeAttachment({ playerId, telegramUserId, name, slot, ready: false, x: 0, z: 5.3, yaw: Math.PI, pitch: 0, health: 200, roundWins: 0, shotTimes: {}, lastShotId: 0, lastInputSeq: 0, lastInputAt: Date.now(), weapon: "pistol", ammo, reserve, reloadUntil: 0, resumeToken })
        server.send(JSON.stringify({ type: "welcome", playerId, roomCode: this.roomCode, slot, resumeToken, resumed: false }))
      }
      this.updatePhase()
      this.broadcastRoomState()
      return new Response(null, { status: 101, webSocket: client })
    }
    return json({ error: "not_found" }, 404)
  }

  async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    this.restorePlayers()
    await this.restorePendingPlayers()
    this.matchEndsAt = await this.state.storage.get<number>("matchEndsAt") ?? this.matchEndsAt
    this.matchDurationSeconds = await this.state.storage.get<number>("matchDurationSeconds") ?? this.matchDurationSeconds
    if (typeof raw !== "string" || raw.length > 16_384) {
      socket.close(1009, "message_too_large")
      return
    }
    let message: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return
      message = parsed as Record<string, unknown>
    } catch { return }

    const attachment = socket.deserializeAttachment() as { playerId?: string } | null
    const player = attachment?.playerId ? this.players.get(attachment.playerId) : undefined
    if (!player) return
    if (this.phase !== "finished" && this.matchEndsAt > 0 && Date.now() >= this.matchEndsAt) {
      this.finishMatchByScore()
      return
    }

    switch (message.type) {
      case "set_ready": {
        const wasFighting = this.phase === "fighting"
        if (message.ready === true && ![...this.players.values()].some(candidate => candidate.ready)) {
          const requestedDuration = Number(message.durationSeconds)
          this.matchDurationSeconds = requestedDuration === 600 ? 600 : 300
          await this.state.storage.put("matchDurationSeconds", this.matchDurationSeconds)
          const requestedArena = message.arenaId
          if (requestedArena === "skyline-golden-hour" || requestedArena === "ironworks-dusk" || requestedArena === "neon-district-night") {
            this.arenaId = requestedArena
            await this.state.storage.put("arenaId", this.arenaId)
          }
        }
        player.ready = message.ready === true
        const attachment = socket.deserializeAttachment() as { playerId: string; name: string; slot: 1 | 2 }
        socket.serializeAttachment({ ...attachment, ready: player.ready })
        this.updatePhase()
        this.broadcastRoomState()
        if (!wasFighting && this.phase === "fighting" && this.players.size === 2) {
          const now = Date.now()
          this.matchEndsAt = now + this.matchDurationSeconds * 1000
          await this.state.storage.put("matchEndsAt", this.matchEndsAt)
          await this.state.storage.setAlarm(this.matchEndsAt)
          this.broadcast({ type: "match_started", arenaId: this.arenaId, seed: crypto.getRandomValues(new Uint32Array(1))[0], serverTime: now, durationSeconds: this.matchDurationSeconds, endsAt: this.matchEndsAt })
        }
        break
      }
      case "continue_round": {
        if (this.phase !== "round_break") break
        player.ready = true
        const attachment = socket.deserializeAttachment() as Record<string, unknown> | null
        socket.serializeAttachment({ ...(attachment ?? {}), ready: true })
        if (this.players.size === 2 && [...this.players.values()].every(candidate => candidate.ready)) {
          this.phase = "fighting"
          const roundNumber = [...this.players.values()].reduce((sum, candidate) => sum + candidate.roundWins, 0) + 1
          this.broadcast({ type: "round_started", roundNumber, serverTime: Date.now(), endsAt: this.matchEndsAt })
          this.broadcastRoomState()
        }
        break
      }
      case "input": {
        if (this.phase !== "fighting") break
        const input = message.input
        if (!input || typeof input !== "object" || Array.isArray(input)) break
        const state = input as Record<string, unknown>
        const valid = Number.isSafeInteger(state.seq) && Number(state.seq) > player.lastInputSeq &&
          Number.isFinite(state.clientTime) &&
          Number.isFinite(state.moveX) && Number(state.moveX) >= -10.2 && Number(state.moveX) <= 10.2 &&
          Number.isFinite(state.moveZ) && Number(state.moveZ) >= -8.5 && Number(state.moveZ) <= 10.2 &&
          Number.isFinite(state.lookYaw) && Math.abs(Number(state.lookYaw)) <= Math.PI * 4 &&
          Number.isFinite(state.lookPitch) && Math.abs(Number(state.lookPitch)) <= Math.PI / 2 &&
          typeof state.crouched === "boolean" && typeof state.aiming === "boolean"
        if (!valid) break
        const inputNow = Date.now()
        const elapsedMs = inputNow - player.lastInputAt
        // The client sends movement snapshots at 20 Hz. Reject faster bursts
        // instead of granting each packet the old minimum movement allowance.
        if (elapsedMs < 35) break
        const elapsed = Math.min(1, Math.max(0, elapsedMs / 1000))
        const deltaX = Number(state.moveX) - player.x
        const deltaZ = Number(state.moveZ) - player.z
        const maxTravel = 5.8 * elapsed + 0.35
        if (Math.hypot(deltaX, deltaZ) > maxTravel) break
        const candidateWorldZ = (player.slot === 1 ? 7 : -20) + Number(state.moveZ)
        if (isInsideCover(Number(state.moveX), candidateWorldZ) && !isInsideCover(player.x, (player.slot === 1 ? 7 : -20) + player.z)) break
        player.lastInputAt = inputNow
        player.lastInputSeq = Number(state.seq)
        player.x = Number(state.moveX)
        player.z = Number(state.moveZ)
        player.yaw = Number(state.lookYaw)
        player.pitch = Number(state.lookPitch)
        const attachment = socket.deserializeAttachment() as Record<string, unknown> | null
        socket.serializeAttachment({ ...(attachment ?? {}), lastInputSeq: player.lastInputSeq, lastInputAt: player.lastInputAt, x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch })
        this.broadcast({ type: "input", input: {
          seq: player.lastInputSeq, clientTime: Date.now(),
          moveX: Number(state.moveX), moveZ: Number(state.moveZ),
          lookYaw: Number(state.lookYaw), lookPitch: Number(state.lookPitch),
          crouched: state.crouched, aiming: state.aiming,
        } }, socket)
        break
      }
      case "fire": {
        if (this.phase !== "fighting") break
        const weapon = message.weapon
        const shotId = message.shotId
        const cooldowns: Record<WeaponId, number> = { pistol: 220, rifle: 115, shotgun: 650, sniper: 850 }
        if (!["pistol", "rifle", "shotgun", "sniper"].includes(String(weapon)) ||
            !Number.isSafeInteger(shotId) || Number(shotId) <= player.lastShotId) {
          socket.send(JSON.stringify({ type: "shot_result", shotId: Number.isSafeInteger(shotId) ? Number(shotId) : 0, shooterId: player.id, hitPlayerId: null, hitZone: null, damage: 0, targetHealth: null, accepted: false }))
          break
        }
        const typedWeapon = weapon as WeaponId
        const now = Date.now()
        const lastShotAt = player.shotTimes[typedWeapon] ?? 0
        if (player.weapon !== typedWeapon || now < player.reloadUntil || player.ammo[typedWeapon] <= 0 || now - lastShotAt < cooldowns[typedWeapon]) {
          socket.send(JSON.stringify({ type: "shot_result", shotId: Number(shotId), shooterId: player.id, hitPlayerId: null, hitZone: null, damage: 0, targetHealth: null, accepted: false }))
          break
        }

        // Aim is taken only from the latest server-validated movement snapshot.
        // Client-supplied fire angles are intentionally ignored to prevent aim spoofing.
        player.shotTimes[typedWeapon] = now
        player.lastShotId = Number(shotId)
        player.ammo[typedWeapon] = Math.max(0, player.ammo[typedWeapon] - 1)
        const attachment = socket.deserializeAttachment() as Record<string, unknown> | null
        socket.serializeAttachment({ ...(attachment ?? {}), shotTimes: player.shotTimes, lastShotId: player.lastShotId, ammo: player.ammo, reserve: player.reserve, weapon: player.weapon, reloadUntil: player.reloadUntil, x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch })
        socket.send(JSON.stringify({ type: "loadout_update", weapon: player.weapon, ammo: player.ammo[player.weapon], reserveAmmo: player.reserve[player.weapon], reloading: false }))

        const target = [...this.players.values()].find(candidate => candidate.id !== player.id)
        let damage = 0
        let hitZone: "head" | "body" | null = null
        if (target && target.health > 0) {
          const shooterWorldZ = player.slot === 1 ? 7 + player.z : -20 + player.z
          const targetWorldZ = target.slot === 1 ? 7 + target.z : -20 + target.z
          const pitch = Math.max(-0.65, Math.min(0.65, player.pitch))
          const horizontal = Math.cos(pitch)
          const direction: [number, number, number] = [
            Math.sin(player.yaw) * horizontal,
            Math.sin(pitch),
            Math.cos(player.yaw) * horizontal * (player.slot === 1 ? 1 : -1),
          ]
          const origin: [number, number, number] = [player.x, 1.42, shooterWorldZ]
          const range = typedWeapon === "sniper" ? 90 : typedWeapon === "rifle" ? 65 : typedWeapon === "shotgun" ? 22 : 48
          const bodyHit = raySphereDistance(origin, direction, [target.x, 1.16, targetWorldZ], 0.68)
          const headHit = raySphereDistance(origin, direction, [target.x, 1.84, targetWorldZ], 0.32)
          const candidates = [
            ...(bodyHit !== null ? [{ distance: bodyHit, zone: "body" as const }] : []),
            ...(headHit !== null ? [{ distance: headHit, zone: "head" as const }] : []),
          ].filter(hit => hit.distance <= range).sort((a, b) => a.distance - b.distance)
          const firstHit = candidates[0]
          if (firstHit) {
            const blocked = ARENA_COVER.some(box => {
              const distance = rayBoxDistance(origin, direction, box)
              return distance !== null && distance < firstHit.distance - 0.08
            })
            if (!blocked) {
              hitZone = firstHit.zone
              const baseDamage: Record<WeaponId, number> = { pistol: 12, rifle: 8, shotgun: 16, sniper: 36 }
              const multiplier: Record<WeaponId, number> = { pistol: 1.6, rifle: 1.5, shotgun: 1.25, sniper: 1.7 }
              damage = hitZone === "head" ? Math.round(baseDamage[typedWeapon] * multiplier[typedWeapon]) : baseDamage[typedWeapon]
              target.health = Math.max(0, target.health - damage)
              const targetAttachment = target.socket?.deserializeAttachment() as Record<string, unknown> | null
              if (target.socket) target.socket.serializeAttachment({ ...(targetAttachment ?? {}), health: target.health })
              else await this.persistDisconnectedPlayer(target)
              target.socket?.send(JSON.stringify({ type: "health_update", health: target.health, damage, hitZone, shooterId: player.id }))
              if (target.health === 0) await this.finishRound(player)
            }
          }
        }
        socket.send(JSON.stringify({ type: "shot_result", shotId: Number(shotId), shooterId: player.id, hitPlayerId: damage > 0 && target ? target.id : null, hitZone, damage, targetHealth: damage > 0 && target ? target.health : null, accepted: true }))
        this.broadcast({ type: "fire", shotId: Number(shotId), weapon: typedWeapon, aimYaw: player.yaw, aimPitch: player.pitch, hit: damage > 0 }, socket)
        break
      }
      case "reload": {
        if (this.phase !== "fighting" || Date.now() < player.reloadUntil) break
        const current = player.weapon
        const missing = MAGAZINES[current] - player.ammo[current]
        if (missing <= 0 || player.reserve[current] <= 0) break
        const transfer = Math.min(missing, player.reserve[current])
        player.ammo[current] += transfer
        player.reserve[current] -= transfer
        player.reloadUntil = Date.now() + 1150
        const attachment = socket.deserializeAttachment() as Record<string, unknown> | null
        socket.serializeAttachment({ ...(attachment ?? {}), ammo: player.ammo, reserve: player.reserve, weapon: player.weapon, reloadUntil: player.reloadUntil })
        socket.send(JSON.stringify({ type: "loadout_update", weapon: current, ammo: player.ammo[current], reserveAmmo: player.reserve[current], reloading: true }))
        this.broadcast({ type: "reload", weapon: current }, socket)
        break
      }
      case "switch_weapon": {
        if (this.phase !== "fighting" || Date.now() < player.reloadUntil || !["pistol", "rifle", "shotgun", "sniper"].includes(String(message.weapon))) break
        player.weapon = message.weapon as WeaponId
        const attachment = socket.deserializeAttachment() as Record<string, unknown> | null
        socket.serializeAttachment({ ...(attachment ?? {}), weapon: player.weapon, ammo: player.ammo, reserve: player.reserve })
        socket.send(JSON.stringify({ type: "loadout_update", weapon: player.weapon, ammo: player.ammo[player.weapon], reserveAmmo: player.reserve[player.weapon], reloading: false }))
        this.broadcast({ type: "switch_weapon", weapon: player.weapon }, socket)
        break
      }
      case "ping":
        socket.send(JSON.stringify({ type: "pong", clientTime: Number(message.clientTime) || 0, serverTime: Date.now() }))
        break
      case "leave_room":
        socket.close(1000, "player_left")
        break
      default:
        socket.send(JSON.stringify({ type: "error", code: "unknown_message", message: "Unsupported duel message" }))
    }
  }

  async webSocketClose(socket: WebSocket, code: number, reason: string): Promise<void> {
    this.restorePlayers()
    await this.restorePendingPlayers()
    this.matchEndsAt = await this.state.storage.get<number>("matchEndsAt") ?? this.matchEndsAt
    this.matchDurationSeconds = await this.state.storage.get<number>("matchDurationSeconds") ?? this.matchDurationSeconds
    const attachment = socket.deserializeAttachment() as Record<string, any> | null
    let player = attachment?.playerId ? this.players.get(attachment.playerId) : undefined
    if (!player && attachment?.playerId) {
      player = {
        ...attachment,
        id: attachment.playerId,
        telegramUserId: attachment.telegramUserId ?? "",
        socket,
        resumeToken: attachment.resumeToken ?? crypto.randomUUID(),
        slot: attachment.slot === 2 ? 2 : 1,
        x: attachment.x ?? 0,
        z: attachment.z ?? 5.3,
        yaw: attachment.yaw ?? Math.PI,
        pitch: attachment.pitch ?? 0,
        health: attachment.health ?? 200,
        roundWins: attachment.roundWins ?? 0,
        shotTimes: attachment.shotTimes ?? {},
        lastShotId: attachment.lastShotId ?? 0,
        lastInputSeq: attachment.lastInputSeq ?? 0,
        lastInputAt: attachment.lastInputAt ?? Date.now(),
        weapon: attachment.weapon ?? "pistol",
        ammo: attachment.ammo ?? { ...MAGAZINES },
        reserve: attachment.reserve ?? { ...RESERVES },
        reloadUntil: attachment.reloadUntil ?? 0,
      } as Player
      this.players.set(player.id, player)
    }
    if (!player || player.socket !== socket) return
    player.socket = null
    if (code === 1000 && reason === "player_left") {
      this.players.delete(player.id)
      if (this.phase !== "finished") this.phase = this.players.size === 0 ? "waiting" : "ready"
    } else {
      const expiresAt = Date.now() + 60_000
      await this.state.storage.put("resume:" + player.resumeToken, { expiresAt, player: { ...attachment, socket: undefined } })
      await this.state.storage.put("roomPhase", this.phase)
      const nextAlarm = this.phase !== "finished" && this.matchEndsAt > Date.now() ? Math.min(expiresAt, this.matchEndsAt) : expiresAt
      await this.state.storage.setAlarm(nextAlarm)
    }
    this.broadcastRoomState()
  }

  async alarm(): Promise<void> {
    await this.restorePendingPlayers()
    this.matchEndsAt = await this.state.storage.get<number>("matchEndsAt") ?? this.matchEndsAt
    this.matchDurationSeconds = await this.state.storage.get<number>("matchDurationSeconds") ?? this.matchDurationSeconds
    const now = Date.now()
    for (const [id, player] of this.players) {
      if (!player.socket) {
        const saved = await this.state.storage.get<{ expiresAt: number }>("resume:" + player.resumeToken)
        if (!saved || saved.expiresAt <= now) {
          await this.state.storage.delete("resume:" + player.resumeToken)
          this.players.delete(id)
        }
      }
    }
    if (this.phase !== "finished" && this.matchEndsAt > 0 && now >= this.matchEndsAt) this.finishMatchByScore()
    if (this.phase !== "finished" && this.players.size < 2) this.phase = this.players.size === 0 ? "waiting" : "ready"
    this.broadcastRoomState()
    const pending = await this.state.storage.list<{ expiresAt: number }>({ prefix: "resume:" })
    const pendingExpiry = [...pending.values()].reduce((earliest, item) => Math.min(earliest, item.expiresAt), Number.POSITIVE_INFINITY)
    const nextAlarm = Math.min(this.phase !== "finished" && this.matchEndsAt > now ? this.matchEndsAt : Number.POSITIVE_INFINITY, pendingExpiry)
    if (Number.isFinite(nextAlarm)) await this.state.storage.setAlarm(nextAlarm)
  }

  private async restorePendingPlayers(): Promise<void> {
    const pending = await this.state.storage.list<{ expiresAt: number; player: Record<string, any> }>({ prefix: "resume:" })
    for (const [key, saved] of pending) {
      const data = saved.player
      if (saved.expiresAt <= Date.now()) {
        if (data?.playerId) this.players.delete(data.playerId)
        await this.state.storage.delete(key)
        continue
      }
      if (!data?.playerId || this.players.has(data.playerId)) continue
      this.players.set(data.playerId, {
        ...data,
        id: data.playerId,
        telegramUserId: String(data.telegramUserId ?? ""),
        socket: null,
        resumeToken: key.slice("resume:".length),
        slot: data.slot === 2 ? 2 : 1,
        ammo: data.ammo ?? { ...MAGAZINES },
        reserve: data.reserve ?? { ...RESERVES },
        shotTimes: data.shotTimes ?? {},
      } as Player)
    }
    if (this.players.size < 2 && this.phase !== "finished") {
      this.phase = this.players.size === 0 ? "waiting" : "ready"
    } else if (pending.size > 0) {
      this.phase = await this.state.storage.get<typeof this.phase>("roomPhase") ?? this.phase
    }
  }

  private sendResumeState(socket: WebSocket, player: Player): void {
    socket.send(JSON.stringify({ type: "loadout_update", weapon: player.weapon, ammo: player.ammo[player.weapon], reserveAmmo: player.reserve[player.weapon], reloading: Date.now() < player.reloadUntil }))
    const opponent = [...this.players.values()].find(candidate => candidate.id !== player.id)
    const opponentWins = opponent?.roundWins ?? 0
    const opponentHealth = opponent?.health ?? 200
    socket.send(JSON.stringify({ type: "resume_state", phase: this.phase, health: player.health, opponentHealth, x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch, roundWins: player.roundWins, opponentWins, lastInputSeq: player.lastInputSeq, matchEndsAt: this.matchEndsAt, durationSeconds: this.matchDurationSeconds }))
    for (const other of this.players.values()) {
      if (other.id !== player.id && other.socket) {
        socket.send(JSON.stringify({ type: "input", input: { seq: other.lastInputSeq, clientTime: Date.now(), moveX: other.x, moveZ: other.z, lookYaw: other.yaw, lookPitch: other.pitch, crouched: false, aiming: false } }))
        socket.send(JSON.stringify({ type: "switch_weapon", weapon: other.weapon }))
      }
    }
    this.broadcastRoomState()
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    await this.webSocketClose(socket, 1006, "socket_error")
  }

  private restorePlayers(): void {
    for (const socket of this.state.getWebSockets()) {
      const attachment = socket.deserializeAttachment() as { playerId?: string; telegramUserId?: string; name?: string; slot?: 1 | 2; ready?: boolean; shotTimes?: Partial<Record<WeaponId, number>>; lastShotId?: number; lastInputSeq?: number; lastInputAt?: number; x?: number; z?: number; yaw?: number; pitch?: number; health?: number; roundWins?: number; weapon?: WeaponId; ammo?: AmmoState; reserve?: AmmoState; reloadUntil?: number; resumeToken?: string } | null
      if (!attachment?.playerId || this.players.has(attachment.playerId)) continue
      this.players.set(attachment.playerId, {
        id: attachment.playerId,
        telegramUserId: attachment.telegramUserId ?? "",
        name: attachment.name ?? "PLAYER",
        ready: attachment.ready === true,
        socket,
        resumeToken: attachment.resumeToken ?? crypto.randomUUID(),
        slot: attachment.slot ?? 1,
        x: attachment.x ?? 0,
        z: attachment.z ?? 2.3,
        yaw: attachment.yaw ?? Math.PI,
        pitch: attachment.pitch ?? 0,
        health: attachment.health ?? 200,
        roundWins: attachment.roundWins ?? 0,
        shotTimes: attachment.shotTimes ?? {},
        lastShotId: attachment.lastShotId ?? 0,
        lastInputSeq: attachment.lastInputSeq ?? 0,
        lastInputAt: attachment.lastInputAt ?? Date.now(),
        weapon: attachment.weapon ?? "pistol",
        ammo: attachment.ammo ?? { ...MAGAZINES },
        reserve: attachment.reserve ?? { ...RESERVES },
        reloadUntil: attachment.reloadUntil ?? 0,
      })
    }
    this.updatePhase()
  }


  private async finishRound(winner: Player): Promise<void> {
    if (this.phase !== "fighting") return
    winner.roundWins += 1
    for (const player of this.players.values()) {
      const attachment = player.socket?.deserializeAttachment() as Record<string, unknown> | null
      if (player.socket) player.socket.serializeAttachment({ ...(attachment ?? {}), health: player.health, roundWins: player.roundWins })
    }
    const score = {
      player1: [...this.players.values()].find(p => p.slot === 1)?.roundWins ?? 0,
      player2: [...this.players.values()].find(p => p.slot === 2)?.roundWins ?? 0,
    }
    this.broadcast({ type: "round_ended", roundNumber: score.player1 + score.player2, winnerPlayerId: winner.id, score })
    if (this.matchEndsAt > 0 && Date.now() >= this.matchEndsAt) {
      this.finishMatchByScore()
      return
    }
    this.phase = "round_break"
    for (const player of this.players.values()) {
      player.ready = false
      player.health = 200
      player.x = 0
      player.z = 5.3
      player.yaw = Math.PI
      player.pitch = 0
      player.shotTimes = {}
      player.weapon = "pistol"
      player.ammo = { ...MAGAZINES }
      player.reserve = { ...RESERVES }
      player.reloadUntil = 0
      const attachment = player.socket?.deserializeAttachment() as Record<string, unknown> | null
      if (player.socket) player.socket.serializeAttachment({ ...(attachment ?? {}), ready: false, health: 200, x: 0, z: 5.3, yaw: Math.PI, pitch: 0, shotTimes: {}, weapon: player.weapon, ammo: player.ammo, reserve: player.reserve, reloadUntil: 0 })
      else await this.persistDisconnectedPlayer(player)
    }
    this.broadcastRoomState()
  }

  private finishMatchByScore(): void {
    if (this.phase === "finished") return
    const player1 = [...this.players.values()].find(player => player.slot === 1)
    const player2 = [...this.players.values()].find(player => player.slot === 2)
    const score1 = player1?.roundWins ?? 0
    const score2 = player2?.roundWins ?? 0
    let winnerPlayerId: string | null = null
    if (score1 > score2) winnerPlayerId = player1?.id ?? null
    else if (score2 > score1) winnerPlayerId = player2?.id ?? null
    else if ((player1?.health ?? 0) > (player2?.health ?? 0)) winnerPlayerId = player1?.id ?? null
    else if ((player2?.health ?? 0) > (player1?.health ?? 0)) winnerPlayerId = player2?.id ?? null
    this.phase = "finished"
    this.broadcast({ type: "match_ended", winnerPlayerId, score: { player1: score1, player2: score2 }, reason: "time" })
    this.broadcastRoomState()
  }

  private updatePhase(): void {
    if (this.players.size < 2) this.phase = "waiting"
    else if (this.phase === "round_break" || this.phase === "finished") return
    else this.phase = [...this.players.values()].every(player => player.ready) ? "fighting" : "ready"
  }

  private async persistDisconnectedPlayer(player: Player): Promise<void> {
    const key = "resume:" + player.resumeToken
    const saved = await this.state.storage.get<{ expiresAt: number }>(key)
    if (!saved) return
    const { socket: _socket, ...data } = player
    await this.state.storage.put(key, { expiresAt: saved.expiresAt, player: { ...data, playerId: player.id } })
  }

  private broadcastRoomState(): void {
    void this.state.storage.put("roomPhase", this.phase)
    this.broadcast({
      type: "room_state",
      phase: this.phase,
      players: [...this.players.values()].map(player => ({
        playerId: player.id, displayName: player.name, ready: player.ready, connected: player.socket !== null,
      })),
    })
  }

  private broadcast(message: unknown, except?: WebSocket): void {
    const data = JSON.stringify(message)
    for (const player of this.players.values()) {
      if (!player.socket || player.socket === except) continue
      try { player.socket.send(data) } catch { player.socket = null }
    }
  }
}
