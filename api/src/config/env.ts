import { z } from 'zod'

const schema = z.object({
  // default local: testes unitários importam módulos que leem env sem banco
  DATABASE_URL: z.string().min(1).default('postgresql://balcao:balcao@localhost:5432/balcao'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  JWT_SECRET: z.string().default('dev-secret'),
  AI_MODE: z.string().default('fake'),
  OPENAI_API_KEY: z.string().optional(),
  UPLOAD_DIR: z.string().default('/tmp/balcao/uploads'),
  TRIAGE_INTERVAL_MS: z.coerce.number().default(2000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
})

export const env = schema.parse(process.env)
