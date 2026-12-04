import { computed, reactive } from 'vue'
import { clearSharedSession, readSharedSession, writeSharedSession } from '../../../ui/session'

export type DevRole = 'ADMIN' | 'OPERATOR' | 'STORE'
export type Role = DevRole | 'DRIVER'

export const isDevMode = import.meta.env.DEV && import.meta.env.MODE !== 'integration'

type Session = {
  accessToken: string
  actor: { role: Role; storeId?: string | null } | null
  expiresAt: string
}

function restoreSession(): Session {
  const empty = { accessToken: '', actor: null, expiresAt: '' }
  if (isDevMode) return empty
  const saved = readSharedSession()
  if (!saved?.actor) return empty
  return { ...saved, actor: { role: saved.actor.role as Role, storeId: saved.actor.storeId ?? null } }
}

export const session = reactive<Session>(restoreSession())

export function saveSession(next: Session) {
  Object.assign(session, next)
  writeSharedSession(next)
}

export function clearSession() {
  session.accessToken = ''
  session.actor = null
  session.expiresAt = ''
  clearSharedSession()
}

export const devActor = reactive<{
  role: DevRole | null
  storeId: string
}>({
  role: isDevMode ? 'ADMIN' : null,
  storeId: '',
})

export const currentRole = computed(() => isDevMode ? devActor.role : session.actor?.role ?? null)
export const currentStoreId = computed(() => isDevMode ? devActor.storeId : session.actor?.storeId ?? '')

export function devActorHeaders(): Record<string, string> {
  if (!isDevMode || devActor.role === null) {
    return {}
  }

  const headers: Record<string, string> = { 'X-Dev-Role': devActor.role }
  if (devActor.role === 'STORE' && devActor.storeId.trim() !== '') {
    headers['X-Dev-Store-Id'] = devActor.storeId.trim()
  }
  return headers
}
