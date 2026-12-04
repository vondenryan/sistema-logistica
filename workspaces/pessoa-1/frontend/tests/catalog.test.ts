import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const storeA = { id: '22222222-2222-4222-8222-222222222222', name: 'Loja A', active: true }
const storeB = { id: '33333333-3333-4333-8333-333333333333', name: 'Loja B', active: true }
const address = { line1: 'Rua Exemplo, 100', line2: null, city: 'Cidade', state: 'SC', country: 'BR', latitude: -26, longitude: -49 }
const originA = { id: '11111111-1111-4111-8111-111111111111', type: 'STORE', storeId: storeA.id, address, active: true }
const originB = { id: '55555555-5555-4555-8555-555555555555', type: 'DISTRIBUTION_CENTER', storeId: storeB.id, address, active: true }
const actor = { actorId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', role: 'OPERATOR', storeId: null, driverId: null }

function backend() {
  const stores = [storeA]
  const origins = [originA]
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL | Request) => {
    const path = String(url)
    let body: unknown = { items: [], page: 0, size: 20, totalItems: 0 }
    if (path.endsWith('/auth/login')) body = { accessToken: 't', tokenType: 'Bearer', expiresAt: '2099-01-01T00:00:00.000Z', actor }
    else if (path.includes('/stores?')) body = { items: [...stores], page: 0, size: 100, totalItems: stores.length }
    else if (path.includes('/origins?')) body = { items: [...origins], page: 0, size: 100, totalItems: origins.length }
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
  return { stores, origins }
}

async function integratedApp() {
  vi.stubEnv('MODE', 'integration')
  vi.resetModules()
  const { default: App } = await import('../src/App.vue')
  const wrapper = mount(App)
  await flushPromises()
  await wrapper.get('input[type=email]').setValue('operator@example.invalid')
  await wrapper.get('input[type=password]').setValue('x')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  return wrapper
}

const button = (wrapper: Awaited<ReturnType<typeof integratedApp>>, text: string) =>
  wrapper.findAll('button').find(b => b.text().includes(text))!
const storeOptions = (wrapper: Awaited<ReturnType<typeof integratedApp>>) =>
  wrapper.findAll('form select')[0].findAll('option').map(o => o.text())

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); sessionStorage.clear() })

describe('catálogo de lojas e origens no formulário de pedido', () => {
  it('mostra a loja cadastrada depois da primeira consulta ao reabrir o formulário', async () => {
    const data = backend()
    const wrapper = await integratedApp()
    await button(wrapper, 'Novo pedido').trigger('click'); await flushPromises()
    expect(storeOptions(wrapper)).toEqual(['Selecione a loja', 'Loja A'])

    data.stores.push(storeB); data.origins.push(originB) // cadastro feito em Frota, com Pedidos aberto
    await button(wrapper, 'Voltar aos pedidos').trigger('click'); await flushPromises()
    await button(wrapper, 'Novo pedido').trigger('click'); await flushPromises()
    expect(storeOptions(wrapper)).toEqual(['Selecione a loja', 'Loja A', 'Loja B'])

    await wrapper.findAll('form select')[0].setValue(storeB.id); await flushPromises()
    expect((wrapper.findAll('form select')[1].element as HTMLSelectElement).value).toBe(originB.id)
    wrapper.unmount()
  })

  it('atualiza as listas sem sair do formulário', async () => {
    const data = backend()
    const wrapper = await integratedApp()
    await button(wrapper, 'Novo pedido').trigger('click'); await flushPromises()
    data.stores.push(storeB)
    await button(wrapper, 'Atualizar listas').trigger('click'); await flushPromises()
    expect(storeOptions(wrapper)).toContain('Loja B')
    wrapper.unmount()
  })
})
