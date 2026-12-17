import { prisma } from './prisma'

export type CountRow = { value: string | null; count: number }

export interface StatsRepository {
  countByStatus(): Promise<CountRow[]>
  countByCategory(): Promise<CountRow[]>
  countByPriority(): Promise<CountRow[]>
}

class PrismaStatsRepository implements StatsRepository {
  async countByStatus() {
    const rows = await prisma.ticket.groupBy({ by: ['status'], _count: { _all: true } })
    return rows.map((row) => ({ value: row.status, count: row._count._all }))
  }

  async countByCategory() {
    const rows = await prisma.ticket.groupBy({ by: ['category'], _count: { _all: true } })
    return rows.map((row) => ({ value: row.category, count: row._count._all }))
  }

  async countByPriority() {
    const rows = await prisma.ticket.groupBy({ by: ['priority'], _count: { _all: true } })
    return rows.map((row) => ({ value: row.priority, count: row._count._all }))
  }
}

export const statsRepository = new PrismaStatsRepository()
