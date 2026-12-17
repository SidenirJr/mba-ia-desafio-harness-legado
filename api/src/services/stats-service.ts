import { CountRow, StatsRepository } from '../repositories/stats-repository'

function tally(rows: CountRow[], keys: string[], nullKey?: string) {
  const result: Record<string, number> = Object.fromEntries(keys.map((key) => [key, 0]))
  rows.forEach((row) => {
    result[row.value ?? nullKey ?? 'null'] = row.count
  })
  return result
}

export class StatsService {
  constructor(private stats: StatsRepository) {}

  async summary() {
    const [statusRows, categoryRows, priorityRows] = await Promise.all([
      this.stats.countByStatus(),
      this.stats.countByCategory(),
      this.stats.countByPriority(),
    ])
    return {
      byStatus: tally(statusRows, ['open', 'in_progress', 'resolved']),
      byCategory: tally(categoryRows, ['billing', 'technical', 'account', 'other', 'untriaged'], 'untriaged'),
      byPriority: tally(priorityRows, ['low', 'medium', 'high', 'urgent', 'untriaged'], 'untriaged'),
    }
  }
}
