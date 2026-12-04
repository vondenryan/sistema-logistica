// Tradução dos erros da API (ProblemDetail) para mensagens que o usuário entende.
// O backend devolve `detail` técnico e, às vezes, em inglês; aqui o `code` decide o texto.

export interface ProblemLike {
  status: number
  code?: string
  detail?: string
  details?: unknown
}

const byCode: Record<string, string> = {
  UNAUTHENTICATED: 'Sua sessão expirou ou você não está conectado. Entre novamente.',
  FORBIDDEN: 'Seu perfil não tem permissão para esta ação.',
  NOT_FOUND: 'Não encontramos o registro solicitado. Ele pode ter sido removido.',
  VALIDATION_ERROR: 'Alguns dados estão inválidos. Confira os campos e tente novamente.',
  CONFLICT: 'Esta ação não é possível no estado atual do registro. Atualize a página e tente novamente.',
  IDEMPOTENCY_CONFLICT: 'Esta operação já foi registrada com outros dados. Atualize a página e confira.',
  ALREADY_ASSIGNED: 'Esta rota já tem motorista e veículo atribuídos.',
  NO_ELIGIBLE_RESOURCE: 'Não há motorista e veículo disponíveis com capacidade para esta rota.',
  PRECONDITION_FAILED: 'Esta ação ainda não pode ser feita. Confira se as etapas anteriores foram concluídas.',
  RATE_LIMITED: 'Muitas tentativas em pouco tempo. Aguarde um instante e tente novamente.',
  UPSTREAM_ERROR: 'Um serviço externo respondeu com erro. Tente novamente em alguns instantes.',
  DEPENDENCY_UNAVAILABLE: 'Um serviço necessário está indisponível. Tente novamente em alguns instantes.',
}

const byStatus: Record<number, string> = {
  400: byCode.VALIDATION_ERROR,
  401: byCode.UNAUTHENTICATED,
  403: byCode.FORBIDDEN,
  404: byCode.NOT_FOUND,
  409: byCode.CONFLICT,
  422: byCode.PRECONDITION_FAILED,
  429: byCode.RATE_LIMITED,
  502: byCode.UPSTREAM_ERROR,
  503: byCode.DEPENDENCY_UNAVAILABLE,
}

const reasons: Record<string, string> = {
  MUST_NOT_BE_BLANK: 'é obrigatório',
  MUST_NOT_BE_NULL: 'é obrigatório',
  REQUIRED: 'é obrigatório',
  MUST_BE_VALID: 'está em formato inválido',
  MUST_MATCH_PATTERN: 'está em formato inválido',
  MUST_BE_IN_RANGE: 'está fora do intervalo permitido',
  MUST_BE_WITHIN_LIMITS: 'excede o tamanho permitido',
  INVALID_VALUE: 'tem um valor inválido',
  INVALID_FORMAT: 'está em formato inválido',
  UNKNOWN_FIELD: 'não é reconhecido',
}

const fields: Record<string, string> = {
  storeId: 'Loja',
  originId: 'Origem',
  routeId: 'Rota',
  orderId: 'Pedido',
  carrierId: 'Transportadora',
  driverId: 'Motorista',
  vehicleId: 'Veículo',
  name: 'Nome',
  email: 'E-mail',
  contactEmail: 'E-mail de contato',
  recipientName: 'Nome do destinatário',
  recipientEmail: 'E-mail do destinatário',
  identifier: 'Identificação',
  capacityKg: 'Capacidade',
  requiredCapacityKg: 'Capacidade necessária',
  receiverName: 'Nome do recebedor',
  reason: 'Motivo',
  line1: 'Endereço',
  line2: 'Complemento',
  city: 'Cidade',
  state: 'UF',
  postalCode: 'CEP',
  latitude: 'Latitude',
  longitude: 'Longitude',
  description: 'Descrição',
  quantity: 'Quantidade',
  unitWeightKg: 'Peso unitário',
}

function fieldLabel(field: string): string {
  const last = field.split('.').pop()?.replace(/\[\d+\]$/, '') ?? field
  return fields[last] ?? field
}

/** Lista legível dos campos inválidos, quando a API os informa. */
export function fieldIssues(details: unknown, overrides: Record<string, string> = {}): string[] {
  if (!Array.isArray(details)) return []
  return details.flatMap((item) => {
    if (typeof item !== 'object' || item === null) return []
    const { field, reason } = item as { field?: unknown; reason?: unknown }
    if (typeof reason === 'string' && overrides[reason]) return [overrides[reason]]
    if (typeof field !== 'string') return []
    const text = typeof reason === 'string' ? reasons[reason] ?? 'tem um valor inválido' : 'tem um valor inválido'
    return [`${fieldLabel(field)} ${text}.`]
  })
}

export function isGenericDetail(problem: ProblemLike): boolean {
  const detail = problem.detail?.trim().toLowerCase() ?? ''
  return detail === '' || detail === (problem.code ?? '').replace(/_/g, ' ').toLowerCase()
}

/**
 * Mensagem principal para o usuário. Nunca devolve o `code` cru.
 * `keepCustomDetail` preserva um `detail` escrito especificamente para o usuário
 * (o backend de pedidos escreve esses textos em português).
 */
export function problemMessage(problem: ProblemLike, options: { keepCustomDetail?: boolean } = {}): string {
  if (options.keepCustomDetail && !isGenericDetail(problem)) return problem.detail!.trim()
  if (problem.code && byCode[problem.code]) return byCode[problem.code]
  if (byStatus[problem.status]) return byStatus[problem.status]
  if (problem.status >= 500) return 'O servidor encontrou um erro inesperado. Tente novamente em alguns instantes.'
  return 'Não foi possível concluir a operação.'
}

/** No login, 401 significa credenciais erradas, não sessão expirada. */
export function loginMessage(problem: ProblemLike): string {
  return problem.status === 401 ? 'E-mail ou senha incorretos.' : problemMessage(problem)
}
