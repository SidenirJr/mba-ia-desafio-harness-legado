import { describe, expect, it } from 'vitest'
import { StatsRepository } from '../repositories/stats-repository'
import { StatsService } from './stats-service'

describe('StatsService', () => {
  it('zera o que não aparece e agrupa sem triagem em untriaged', async () => {
    const repo: StatsRepository = {
      countByStatus: async () => [{ value: 'open', count: 2 }],
      countByCategory: async () => [{ value: null, count: 1 }, { value: 'billing', count: 3 }],
      countByPriority: async () => [],
    }
    expect(await new StatsService(repo).summary()).toEqual({
      byStatus: { open: 2, in_progress: 0, resolved: 0 },
      byCategory: { billing: 3, technical: 0, account: 0, other: 0, untriaged: 1 },
      byPriority: { low: 0, medium: 0, high: 0, urgent: 0, untriaged: 0 },
    })
  })
})
