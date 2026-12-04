// Sessão compartilhada pelos três módulos servidos no mesmo gateway.
// Fica em sessionStorage (por aba), com a mesma chave e o mesmo formato,
// para que entrar em um módulo valha para os outros.
export const SESSION_KEY = 'logistica.session'

export interface SharedActor {
  actorId?: string
  role: string
  storeId?: string | null
  driverId?: string | null
}

export interface SharedSession {
  accessToken: string
  expiresAt: string
  actor: SharedActor | null
}

export function readSharedSession(storage: Storage = sessionStorage): SharedSession | null {
  try {
    const saved = JSON.parse(storage.getItem(SESSION_KEY) ?? 'null') as
      (Partial<SharedSession> & { token?: string }) | null
    // `token` é o formato antigo do módulo de pedidos.
    const accessToken = saved?.accessToken ?? saved?.token
    const expiresAt = saved?.expiresAt
    if (!accessToken || !expiresAt || !(Date.parse(expiresAt) > Date.now())) {
      storage.removeItem(SESSION_KEY)
      return null
    }
    return { accessToken, expiresAt, actor: saved?.actor ?? null }
  } catch {
    storage.removeItem(SESSION_KEY)
    return null
  }
}

export function writeSharedSession(session: SharedSession, storage: Storage = sessionStorage) {
  storage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearSharedSession(storage: Storage = sessionStorage) {
  storage.removeItem(SESSION_KEY)
}
