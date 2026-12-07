import { describe, expect, it } from 'vitest'
import { availabilityLabel } from './availability'

describe('disponibilidade da frota', () => {
  it('distingue livre, em rota e inativo', () => {
    expect(availabilityLabel({ active: true })).toBe('Disponível')
    expect(availabilityLabel({ active: false })).toBe('Indisponível (inativo)')
    expect(availabilityLabel({ active: true, currentRouteId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' })).toBe('Em rota #aaaaaaaa')
  })
})
