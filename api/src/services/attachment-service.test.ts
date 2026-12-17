import { describe, expect, it } from 'vitest'
import { DomainError } from '../domain/errors'
import { Attachment, CurrentUser, Ticket } from '../domain/ticket'
import { AttachmentRepository, NewAttachment } from '../repositories/attachment-repository'
import { AttachmentService } from './attachment-service'
import { TicketService } from './ticket-service'

const ticket = { id: 't1', customerId: 'c1' } as Ticket

const fakeTickets = {
  getById: async (user: CurrentUser, id: string) => {
    if (id !== ticket.id || (user.role === 'customer' && user.id !== ticket.customerId)) {
      throw new DomainError('not_found', 'Chamado não encontrado')
    }
    return ticket
  },
} as TicketService

const fakeAttachments: AttachmentRepository = {
  create: async (data: NewAttachment): Promise<Attachment> => ({ id: 'att1', createdAt: new Date(), ...data }),
  findById: async () => null,
}

const owner: CurrentUser = { id: 'c1', role: 'customer' }

function file(overrides: { size?: number; mimetype?: string; originalname?: string }) {
  return { size: 10, mimetype: 'text/plain', originalname: 'a.txt', buffer: Buffer.from(''), ...overrides }
}

describe('AttachmentService', () => {
  const service = new AttachmentService(fakeAttachments, fakeTickets)

  it('exige arquivo', async () => {
    await expect(service.upload(owner, 't1', undefined)).rejects.toMatchObject({ code: 'validation_error' })
  })

  it('recusa arquivo maior que 5 MB', async () => {
    await expect(service.upload(owner, 't1', file({ size: 5 * 1024 * 1024 + 1 }))).rejects.toMatchObject({
      code: 'file_too_large',
    })
  })

  it('recusa tipo não suportado', async () => {
    await expect(service.upload(owner, 't1', file({ mimetype: 'image/gif', originalname: 'a.gif' }))).rejects.toMatchObject({
      code: 'unsupported_type',
    })
  })

  it('não deixa outro cliente enviar', async () => {
    await expect(service.upload({ id: 'c2', role: 'customer' }, 't1', undefined)).rejects.toMatchObject({
      code: 'not_found',
    })
  })
})
