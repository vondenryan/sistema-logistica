import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules() })

it('escolhe o pedido numa lista de confirmados e mostra o recibo em português', async () => {
  vi.stubEnv('MODE', 'integration'); vi.resetModules()
  const quoted = '44444444-4444-4444-8444-444444444444', unquoted = '55555555-5555-4555-8555-555555555555'
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).startsWith('/api/v1/orders?')) return new Response(JSON.stringify({ items: [
      { orderId: quoted, recipientName: 'Maria', status: 'CONFIRMED', freightAmount: '30.00' },
      { orderId: unquoted, recipientName: 'João', status: 'CONFIRMED', freightAmount: null },
      { orderId: 'draft', recipientName: 'Rascunho', status: 'DRAFT', freightAmount: null },
    ] }))
    expect(JSON.parse(String(init?.body))).toEqual({ orderId: quoted, documentType: 'NFE_SIMULATED' })
    return new Response(JSON.stringify({ documentId: 'doc-1', orderId: quoted, documentType: 'NFE_SIMULATED', status: 'GENERATED' }), { status: 201 })
  })
  vi.stubGlobal('fetch', fetchMock)
  const { default: DocumentsView } = await import('../src/DocumentsView.vue')
  const w = mount(DocumentsView)
  await flushPromises()
  const options = w.findAll('select[aria-label="Pedido"] option')
  expect(options.map(o => o.text())).toEqual(['Escolha um pedido confirmado', 'Maria · #44444444', 'João · #55555555 (frete não cotado)'])
  expect((options[2].element as HTMLOptionElement).disabled).toBe(true)
  await w.get('select[aria-label="Pedido"]').setValue(quoted)
  await w.get('select[aria-label="Tipo de Documento"]').setValue('NFE_SIMULATED')
  await w.get('form').trigger('submit')
  await flushPromises()
  const receipt = w.get('.receipt').text()
  expect(receipt).toContain('Maria · #44444444')
  expect(receipt).toContain('NF-e simulada')
  expect(receipt).toContain('Gerado')
})
