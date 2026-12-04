import { beforeEach, describe, expect, it } from 'vitest'
import { SESSION_KEY, clearSharedSession, readSharedSession, writeSharedSession } from '../../../ui/session'
import { fieldIssues, loginMessage, problemMessage } from '../../../ui/problems'

describe('sessão compartilhada entre módulos', () => {
  beforeEach(() => sessionStorage.clear())

  it('grava e lê a mesma sessão em todos os módulos', () => {
    writeSharedSession({ accessToken: 't', expiresAt: '2099-01-01T00:00:00Z', actor: { role: 'ADMIN' } })
    expect(readSharedSession()).toEqual({ accessToken: 't', expiresAt: '2099-01-01T00:00:00Z', actor: { role: 'ADMIN' } })
    clearSharedSession()
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('aceita o formato antigo do módulo de pedidos e descarta sessão expirada ou inválida', () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token: 'old', expiresAt: '2099-01-01T00:00:00Z' }))
    expect(readSharedSession()?.accessToken).toBe('old')
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ accessToken: 'x', expiresAt: '2000-01-01T00:00:00Z' }))
    expect(readSharedSession()).toBeNull()
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull()
    sessionStorage.setItem(SESSION_KEY, '{')
    expect(readSharedSession()).toBeNull()
  })
})

describe('mensagens de erro da API', () => {
  it('troca códigos técnicos por texto em português', () => {
    expect(problemMessage({ status: 401, code: 'UNAUTHENTICATED', detail: 'unauthenticated' })).toContain('Entre novamente')
    expect(problemMessage({ status: 403, code: 'FORBIDDEN', detail: 'forbidden' })).toBe('Seu perfil não tem permissão para esta ação.')
    expect(problemMessage({ status: 404, code: 'NOT_FOUND', detail: 'Resource not found' })).not.toContain('NOT_FOUND')
    expect(problemMessage({ status: 500 })).toContain('erro inesperado')
  })

  it('mantém um detail escrito para o usuário só quando pedido', () => {
    const problem = { status: 400, code: 'VALIDATION_ERROR', detail: 'O corpo da requisição contém JSON inválido.' }
    expect(problemMessage(problem, { keepCustomDetail: true })).toBe(problem.detail)
    expect(problemMessage({ ...problem, detail: 'validation error' }, { keepCustomDetail: true })).toContain('Alguns dados')
  })

  it('descreve campos inválidos e trata 401 no login como credencial errada', () => {
    expect(fieldIssues([{ field: 'destination.postalCode', reason: 'MUST_MATCH_PATTERN' }])).toEqual(['CEP está em formato inválido.'])
    expect(fieldIssues([{ field: 'originId', reason: 'X' }], { X: 'Origem errada.' })).toEqual(['Origem errada.'])
    expect(loginMessage({ status: 401, code: 'UNAUTHENTICATED' })).toBe('E-mail ou senha incorretos.')
  })
})
