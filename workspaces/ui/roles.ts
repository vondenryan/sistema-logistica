// Nome dos perfis em português, igual nos três módulos.
const labels: Record<string, string> = {
  ADMIN: 'Administrador',
  OPERATOR: 'Operador',
  STORE: 'Loja',
  DRIVER: 'Motorista',
}

export function roleLabel(role: string | null | undefined): string {
  return role ? labels[role] ?? role : ''
}
