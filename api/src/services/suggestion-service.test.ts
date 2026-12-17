import { describe, expect, it } from 'vitest'
import { Ticket } from '../domain/ticket'
import { User } from '../domain/user'
import { UserRepository } from '../repositories/user-repository'
import { SuggestionService } from './suggestion-service'
import { TicketService } from './ticket-service'

const tickets = {
  getById: async () => ({ title: 'Erro no login', description: 'não entra', customerId: 'c1' }) as Ticket,
} as unknown as TicketService

function users(found: Pick<User, 'name'> | null) {
  return { findById: async () => found } as unknown as UserRepository
}

describe('SuggestionService', () => {
  it('cliente não pede sugestão', async () => {
    const service = new SuggestionService(tickets, users(null))
    await expect(service.suggestReply({ id: 'c1', role: 'customer' }, 't1')).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('monta a sugestão fake com o nome do cliente', async () => {
    const service = new SuggestionService(tickets, users({ name: 'Maria' }))
    expect(await service.suggestReply({ id: 'a1', role: 'agent' }, 't1')).toBe(
      'Olá, Maria! Recebemos o seu chamado "Erro no login" e a nossa equipe já está analisando.',
    )
  })

  it('usa "cliente" quando o autor não existe mais', async () => {
    const service = new SuggestionService(tickets, users(null))
    expect(await service.suggestReply({ id: 'a1', role: 'agent' }, 't1')).toContain('Olá, cliente!')
  })
})
