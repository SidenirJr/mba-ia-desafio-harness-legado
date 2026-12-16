import { Router } from 'express'
import { asyncHandler } from '../errors'
import { healthService } from '../../services/container'

const router = Router()

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    if (await healthService.isDatabaseUp()) {
      res.json({ status: 'ok', db: 'ok' })
    } else {
      res.status(503).json({ error: 'db_unavailable', message: 'Banco de dados não responde' })
    }
  }),
)

export default router
