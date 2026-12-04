import { afterEach, describe, expect, it, vi } from 'vitest'

describe('sessão compartilhada com Pedidos', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
    sessionStorage.clear()
  })

  it('reaproveita a sessão gravada por Pedidos, sem pedir novo login', async () => {
    vi.stubEnv('MODE', 'integration')
    vi.resetModules()
    sessionStorage.setItem('logistica.session', JSON.stringify({
      accessToken: 'shared',
      expiresAt: '2099-01-01T00:00:00Z',
      actor: { actorId: 'a1', role: 'OPERATOR', storeId: null, driverId: null },
    }))
    const { session, currentRole } = await import('./devActor')
    expect(session.accessToken).toBe('shared')
    expect(currentRole.value).toBe('OPERATOR')
  })

  it('ignora um registro sem ator e pede login', async () => {
    vi.stubEnv('MODE', 'integration')
    vi.resetModules()
    sessionStorage.setItem('logistica.session', JSON.stringify({ token: 'old', expiresAt: '2099-01-01T00:00:00Z' }))
    const { session } = await import('./devActor')
    expect(session.actor).toBeNull()
  })
})
