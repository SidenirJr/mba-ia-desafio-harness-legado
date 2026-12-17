import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { DomainError } from '../domain/errors'
import { User } from '../domain/user'
import { UserRepository } from '../repositories/user-repository'

const registerSchema = z.object({
  name: z.string().trim().min(1, 'Nome é obrigatório'),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres'),
})

const loginSchema = z.object({
  email: z.string().trim().toLowerCase(),
  password: z.string(),
})

function serializeUser(user: User) {
  return { id: user.id, name: user.name, email: user.email, role: user.role }
}

export class AuthService {
  constructor(private users: UserRepository) {}

  async register(input: unknown) {
    const parsed = registerSchema.safeParse(input)
    if (!parsed.success) {
      throw new DomainError('validation_error', parsed.error.issues[0].message)
    }
    const existing = await this.users.findByEmail(parsed.data.email)
    if (existing) throw new DomainError('email_taken', 'E-mail já cadastrado')
    const passwordHash = await bcrypt.hash(parsed.data.password, 10)
    const user = await this.users.create({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
      role: 'customer',
    })
    return serializeUser(user)
  }

  async login(input: unknown) {
    const parsed = loginSchema.safeParse(input)
    if (!parsed.success) {
      throw new DomainError('validation_error', parsed.error.issues[0].message)
    }
    const user = await this.users.findByEmail(parsed.data.email)
    if (!user) throw new DomainError('invalid_credentials', 'E-mail ou senha inválidos')
    const ok = await bcrypt.compare(parsed.data.password, user.passwordHash)
    if (!ok) throw new DomainError('invalid_credentials', 'E-mail ou senha inválidos')
    return serializeUser(user)
  }

  async getProfile(id: string) {
    const user = await this.users.findById(id)
    if (!user) throw new DomainError('unauthorized', 'Usuário não encontrado')
    return serializeUser(user)
  }
}
