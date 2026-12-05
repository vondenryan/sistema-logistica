import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const routeId = '33333333-3333-4333-8333-333333333333'
const storeId = '22222222-2222-4222-8222-222222222222', originId = '11111111-1111-4111-8111-111111111111'
const driverId = '55555555-5555-4555-8555-555555555555', vehicleId = '66666666-6666-4666-8666-666666666666'
const stop = '44444444-4444-4444-8444-444444444444'
const route = { routeId, storeId, originId, status: 'ASSIGNED', orderIds: [stop], driverId, vehicleId, startedAt: null }

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules() })

describe('detalhe da rota', () => {
  it('mostra nomes de loja, origem, motorista, veículo e destinatário no lugar dos códigos', async () => {
    vi.stubEnv('MODE', 'integration'); vi.resetModules()
    const data: Record<string, unknown> = {
      '/orders?': { items: [], page: 0, size: 20, totalItems: 0 },
      '/routes?page=': { items: [{ routeId, status: 'ASSIGNED' }], hasNext: false },
      [`/routes/${routeId}`]: route,
      [`/stores/${storeId}`]: { id: storeId, name: 'Loja Centro', active: true },
      [`/origins/${originId}`]: { id: originId, type: 'DISTRIBUTION_CENTER', storeId, active: true, address: { line1: 'Rua A, 1', city: 'Joinville', state: 'SC' } },
      [`/drivers/${driverId}`]: { id: driverId, name: 'Ana Motorista' },
      [`/vehicles/${vehicleId}`]: { id: vehicleId, identifier: 'ABC1D23' },
      [`/orders/${stop}`]: { orderId: stop, recipientName: 'Maria Cliente' },
    }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const key = Object.keys(data).find(k => String(url).includes(k) && (k.endsWith('?') || k.endsWith('=') || String(url).endsWith(k)))
      return new Response(JSON.stringify(key ? data[key] : { status: 404, detail: 'x', details: [] }), { status: key ? 200 : 404 })
    }))
    const { Api } = await import('../src/api')
    const { default: RoutesView } = await import('../src/RoutesView.vue')
    const w = mount(RoutesView, { props: { api: new Api(() => 'x'), role: 'OPERATOR' } })
    await flushPromises()
    await w.get('tbody button').trigger('click')
    await flushPromises()
    const card = w.get('.route-card').text()
    for (const text of ['Atribuída', 'Loja Centro', 'Centro de distribuição · Rua A, 1, Joinville/SC', 'Ana Motorista', 'ABC1D23', 'Maria Cliente']) expect(card).toContain(text)
    expect(card).not.toContain(driverId)
    w.unmount()
  })
})
