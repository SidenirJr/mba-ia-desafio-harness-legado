import { Request, Response } from 'express'
import { describe, expect, it } from 'vitest'
import { DomainError, ErrorCode } from '../domain/errors'
import { errorHandler } from './errors'

function handle(err: unknown) {
  const out = { status: 0, body: undefined as unknown }
  const res = {
    status(code: number) {
      out.status = code
      return this
    },
    json(body: unknown) {
      out.body = body
      return this
    },
  } as unknown as Response
  errorHandler(err, {} as Request, res, () => undefined)
  return out
}

describe('errorHandler', () => {
  it.each<[ErrorCode, number]>([
    ['validation_error', 422],
    ['unauthorized', 401],
    ['invalid_credentials', 401],
    ['forbidden', 403],
    ['not_found', 404],
    ['email_taken', 409],
    ['invalid_transition', 409],
    ['file_too_large', 413],
    ['unsupported_type', 415],
  ])('mapeia %s para %i', (code, status) => {
    expect(handle(new DomainError(code, 'msg'))).toEqual({ status, body: { error: code, message: 'msg' } })
  })

  it('JSON inválido vira 400', () => {
    expect(handle({ type: 'entity.parse.failed' })).toEqual({
      status: 400,
      body: { error: 'bad_request', message: 'JSON inválido' },
    })
  })
})
