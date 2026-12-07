// Disponibilidade de motorista ou veículo para novas rotas, a partir do cadastro.
export function availabilityLabel(resource: { active: boolean; currentRouteId?: string }): string {
  if (resource.currentRouteId) return `Em rota #${resource.currentRouteId.slice(0, 8)}`
  return resource.active ? 'Disponível' : 'Indisponível (inativo)'
}
