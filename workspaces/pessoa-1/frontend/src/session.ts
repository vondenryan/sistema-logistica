import { reactive } from 'vue'
import { Api, ApiError, type Actor } from './api'
import { clearSharedSession, readSharedSession, writeSharedSession } from '../../../ui/session'
export function createSession(storage: Storage = sessionStorage) {
  const state = reactive<{ token: string | null; actor: Actor | null; expiresAt: string | null }>({ token: null, actor: null, expiresAt: null })
  let generation = 0
  let expiryTimer: ReturnType<typeof setTimeout> | undefined
  const api = new Api(() => { if (state.expiresAt && Date.parse(state.expiresAt) <= Date.now()) logout(); return state.token })
  function scheduleExpiry() { if (expiryTimer) clearTimeout(expiryTimer); const remaining = Date.parse(state.expiresAt || '') - Date.now(); if (Number.isFinite(remaining)) expiryTimer = setTimeout(() => { if (remaining > 2147483647) scheduleExpiry(); else logout() }, Math.max(0, Math.min(remaining, 2147483647))) }
  function logout() { generation++; if (expiryTimer) clearTimeout(expiryTimer); state.token = null; state.actor = null; state.expiresAt = null; clearSharedSession(storage) }
  async function login(email: string, password: string) {
    const current = ++generation
    const result = await api.login(email, password)
    if (current !== generation) return false
    if (!Number.isFinite(Date.parse(result.expiresAt)) || Date.parse(result.expiresAt) <= Date.now()) { logout(); throw new Error('Sessão expirada. Entre novamente.') }
    state.token = result.accessToken; state.actor = result.actor; state.expiresAt = result.expiresAt
    scheduleExpiry()
    writeSharedSession({ accessToken: result.accessToken, expiresAt: result.expiresAt, actor: result.actor }, storage)
    return true
  }
  async function restore() {
    const current = ++generation
    try {
      const saved = readSharedSession(storage)
      if (!saved) { logout(); return false }
      state.token = saved.accessToken; state.expiresAt = saved.expiresAt; scheduleExpiry(); const actor = await api.me(); if (current !== generation) return false; state.actor = actor
      // Regrava no formato compartilhado, com o ator: uma sessão antiga ({ token, expiresAt }) passa a valer também em Frota e Entregas.
      writeSharedSession({ accessToken: saved.accessToken, expiresAt: saved.expiresAt, actor }, storage); return true
    } catch (error) { if (current !== generation) return false; logout(); if (!(error instanceof ApiError && error.problem.status === 401)) throw error }
  }
  return { state, api, login, logout, restore }
}
