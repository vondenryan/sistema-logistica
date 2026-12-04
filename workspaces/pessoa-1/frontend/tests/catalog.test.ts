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
    else if (path.includes('/stores?') || path.includes('/origins?')) {
      const list = path.includes('/stores?') ? stores : origins
      const page = Number(new URL(path, 'http://x').searchParams.get('page'))
      body = { items: list.slice(page * 100, page * 100 + 100), page, size: 100, totalItems: list.length }
    }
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

  it('sinaliza catálogo com mais de mil lojas e permite usar uma loja após a décima página pelo código', async () => {
    const data = backend()
    for (let i = 1; i <= 1000; i++) data.stores.push({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, name: `Loja ${i}`, active: true })
    // data.stores tem 1.001 lojas: a "Loja 1000" é a 1.001ª, fora das 10 primeiras páginas.
    const last = data.stores[1000]
    const lastOrigin = { ...originA, id: '66666666-6666-4666-8666-666666666666', storeId: last.id }
    const wrapper = await integratedApp()
    await button(wrapper, 'Novo pedido').trigger('click'); await flushPromises()

    expect(storeOptions(wrapper)).toHaveLength(1001) // placeholder + 1.000 lojas
    expect(storeOptions(wrapper)).not.toContain(last.name)
    expect(wrapper.get('[role=status].alert').text()).toContain('primeiros 1.000 cadastros')

    await wrapper.get('.catalog-tools input[type=checkbox]').setValue(true)
    await wrapper.get('input[placeholder="UUID da loja"]').setValue(last.id)
    await wrapper.get('input[placeholder="UUID da origem"]').setValue(lastOrigin.id)
    // Fora do catálogo, o modo manual fica travado: um código digitado não some da tela.
    expect((wrapper.get('.catalog-tools input[type=checkbox]').element as HTMLInputElement).disabled).toBe(true)
    expect((wrapper.get('input[placeholder="UUID da loja"]').element as HTMLInputElement).value).toBe(last.id)
    wrapper.unmount()
  })

  it('abre um rascunho com loja fora do catálogo nos campos de código', async () => {
    const data = backend()
    const draft = {
      orderId: '44444444-4444-4444-8444-444444444444', storeId: storeB.id, originId: originB.id, status: 'DRAFT',
      destination: address, recipientName: 'Cliente', items: [{ description: 'Caixa', quantity: 1, unitWeightKg: '1.000' }],
      totalWeightKg: '1.000', freightAmount: null, currency: 'BRL', trackingCode: 'TRK-X', createdAt: '2026-11-14T12:00:00.000Z',
    }
    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const base = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (url: string | URL | Request, init?: RequestInit) => {
      const path = String(url)
      if (path.includes('/orders?')) return new Response(JSON.stringify({ items: [draft], page: 0, size: 20, totalItems: 1 }), { status: 200 })
      if (path.endsWith(`/orders/${draft.orderId}`)) return new Response(JSON.stringify(draft), { status: 200 })
      return base(url, init)
    })
    expect(data.stores).not.toContainEqual(storeB)
    const wrapper = await integratedApp()
    await wrapper.get('tbody button').trigger('click'); await flushPromises()
    await button(wrapper, 'Editar rascunho').trigger('click'); await flushPromises()
    expect((wrapper.get('input[placeholder="UUID da loja"]').element as HTMLInputElement).value).toBe(storeB.id)
    expect((wrapper.get('input[placeholder="UUID da origem"]').element as HTMLInputElement).value).toBe(originB.id)
    wrapper.unmount()
  })
})
