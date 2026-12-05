import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api'
import { devActor } from '../devActor'
import FleetAssignmentView from './FleetAssignmentView.vue'

const apiMocks = vi.hoisted(() => ({
  getFleetAssignment: vi.fn(),
  getDriver: vi.fn(),
  getVehicle: vi.fn(),
  getCarrier: vi.fn(),
  createFleetAssignment: vi.fn(),
  listDrivers: vi.fn(),
  listVehicles: vi.fn(),
}))

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>()
  return { ...actual, api: apiMocks }
})

const routeId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const carrierId = '77777777-7777-4777-8777-777777777777'
const snapshot = {
  assignmentId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  routeId,
  driverId: '55555555-5555-4555-8555-555555555557',
  vehicleId: '66666666-6666-4666-8666-666666666668',
  carrierId,
  fleetType: 'THIRD_PARTY' as const,
}

describe('tela de atribuição de frota', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    devActor.role = 'ADMIN'
    apiMocks.getFleetAssignment.mockResolvedValue(snapshot)
    apiMocks.getDriver.mockResolvedValue({
      id: snapshot.driverId,
      name: 'Motorista Terceirizado 1',
      carrierId,
      active: true,
    })
    apiMocks.getVehicle.mockResolvedValue({
      id: snapshot.vehicleId,
      identifier: 'TER-001',
      capacityKg: '2000.000',
      fleetType: 'THIRD_PARTY',
      carrierId,
      active: true,
    })
    apiMocks.listDrivers.mockResolvedValue({ items: [], page: 0, size: 100, totalItems: 0 })
    apiMocks.listVehicles.mockResolvedValue({ items: [], page: 0, size: 100, totalItems: 0 })
    apiMocks.getCarrier.mockResolvedValue({
      id: carrierId,
      name: 'Transportadora Parceira Alfa',
      active: true,
    })
  })

  it('consulta qualquer UUID e exibe motorista, veículo, transportadora e tipo', async () => {
    const wrapper = mount(FleetAssignmentView)
    await wrapper.get('#assignment-route-id').setValue(routeId)
    await wrapper.get('.lookup-form').trigger('submit')
    await flushPromises()

    expect(apiMocks.getFleetAssignment).toHaveBeenCalledWith(routeId)
    expect(wrapper.text()).toContain('Motorista Terceirizado 1')
    expect(wrapper.text()).toContain('TER-001')
    expect(wrapper.text()).toContain('Transportadora Parceira Alfa')
    expect(wrapper.text()).toContain('Tipo de frota: Terceirizada')
  })

  it('lista a frota em rota e abre os detalhes sem digitar o código', async () => {
    apiMocks.listDrivers.mockResolvedValue({ items: [
      { id: snapshot.driverId, name: 'Motorista Terceirizado 1', active: true, currentRouteId: routeId },
      { id: 'd2', name: 'Livre', active: true },
      { id: 'd3', name: 'Inativo', active: false },
    ], page: 0, size: 100, totalItems: 3 })
    apiMocks.listVehicles.mockResolvedValue({ items: [
      { id: snapshot.vehicleId, identifier: 'TER-001', capacityKg: '1', fleetType: 'THIRD_PARTY', active: true, currentRouteId: routeId },
    ], page: 0, size: 100, totalItems: 1 })
    const wrapper = mount(FleetAssignmentView)
    await flushPromises()

    expect(wrapper.text()).toContain('1 motorista(s) e 0 veículo(s) disponíveis')
    const row = wrapper.get('tbody tr')
    expect(row.text()).toContain('#aaaaaaaa')
    expect(row.text()).toContain('Motorista Terceirizado 1')
    expect(row.text()).toContain('TER-001')
    await row.get('button').trigger('click')
    await flushPromises()
    expect(apiMocks.getFleetAssignment).toHaveBeenCalledWith(routeId)
    expect(wrapper.text()).toContain('Transportadora Parceira Alfa')
    expect(wrapper.findAll('button').filter(b => b.text() === 'Atribuir rota' && !b.element.closest('.store-form-panel'))).toHaveLength(0)
  })

  it('envia valores editáveis ao POST de demonstração e exibe o resultado', async () => {
    apiMocks.createFleetAssignment.mockResolvedValue(snapshot)
    const wrapper = mount(FleetAssignmentView)
    await wrapper.get('#demo-capacity').setValue('125.500')
    await wrapper.get('.store-form-panel form').trigger('submit')
    await flushPromises()

    expect(apiMocks.createFleetAssignment).toHaveBeenCalledWith({
      routeId: '33333333-3333-4333-8333-333333333333',
      originId: '11111111-1111-4111-8111-111111111111',
      requiredCapacityKg: '125.500',
    })
    expect(wrapper.text()).toContain('Atribuição criada.')
    expect(wrapper.text()).toContain('Transportadora Parceira Alfa')
  })

  it('mostra mensagens próprias para falhas de atribuição', async () => {
    const errors = [
      {
        error: new ApiError('No eligible resource.', 409, 'NO_ELIGIBLE_RESOURCE', undefined),
        message: 'Não há motorista e veículo elegíveis',
      },
      {
        error: new ApiError('Idempotency conflict.', 409, 'IDEMPOTENCY_CONFLICT', undefined),
        message: 'Esta rota já foi atribuída com dados diferentes',
      },
      {
        error: new ApiError('Not found.', 404, 'NOT_FOUND', undefined),
        message: 'Esta rota ainda não tem motorista e veículo atribuídos',
      },
    ]
    for (const { error } of errors) {
      apiMocks.createFleetAssignment.mockRejectedValueOnce(error)
    }
    const wrapper = mount(FleetAssignmentView)

    for (const { message } of errors) {
      await wrapper.get('.store-form-panel form').trigger('submit')
      await flushPromises()
      expect(wrapper.get('.store-form-panel [role="alert"]').text()).toContain(message)
    }
  })

  it('não mostra consulta ou formulário para STORE', async () => {
    devActor.role = 'STORE'
    const wrapper = mount(FleetAssignmentView)
    await flushPromises()

    expect(wrapper.text()).toContain('não tem acesso')
    expect(wrapper.find('#demo-assignment-title').exists()).toBe(false)
    expect(wrapper.find('#lookup-title').exists()).toBe(false)
    expect(apiMocks.getFleetAssignment).not.toHaveBeenCalled()
    expect(apiMocks.createFleetAssignment).not.toHaveBeenCalled()
    expect(apiMocks.listDrivers).not.toHaveBeenCalled()
  })
})
