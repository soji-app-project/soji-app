// 企業の月ごとの請求明細（確定した支払いを、確定した月ごとにまとめる。月の区切りは日本時間）

const TOKYO_OFFSET_MS = 9 * 60 * 60_000

export interface YearMonth {
  year: number
  // 1〜12
  month: number
}

// その時刻が日本時間で何年何月か
export function tokyoYearMonth(at: number): YearMonth {
  const shifted = new Date(at + TOKYO_OFFSET_MS)
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1 }
}

// 日本時間のその月の範囲（from 以上 to 未満）
export function tokyoMonthRange({ year, month }: YearMonth): { from: number; to: number } {
  return {
    from: Date.UTC(year, month - 1, 1) - TOKYO_OFFSET_MS,
    to: Date.UTC(year, month, 1) - TOKYO_OFFSET_MS,
  }
}

// 明細を見られる最初の月
export const FIRST_STATEMENT_MONTH: YearMonth = { year: 2020, month: 1 }

const monthIndex = ({ year, month }: YearMonth): number => year * 12 + (month - 1)

// 月を delta か月ずらす
export function shiftMonth(yearMonth: YearMonth, delta: number): YearMonth {
  const index = monthIndex(yearMonth) + delta
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

// 明細を見られる月か（2020 年 1 月から、日本時間の今月まで。先の月は見られない）
export function isSelectableMonth(yearMonth: YearMonth, now: number): boolean {
  const { year, month } = yearMonth
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return false
  const index = monthIndex(yearMonth)
  return index >= monthIndex(FIRST_STATEMENT_MONTH) && index <= monthIndex(tokyoYearMonth(now))
}

// 明細の 1 行（確定した応募 1 件）
export interface StatementLine {
  assignmentId: string
  approvedAt: number
  missionTitle: string
  venueName: string
  workerName: string
  // 途中で終えた件か
  partial: boolean
  payYen: number
  transportYen: number
}

export interface StatementTotal {
  count: number
  payYen: number
  transportYen: number
  // 報酬 + 交通費
  totalYen: number
}

export function totalOf(lines: Pick<StatementLine, 'payYen' | 'transportYen'>[]): StatementTotal {
  const payYen = lines.reduce((sum, line) => sum + line.payYen, 0)
  const transportYen = lines.reduce((sum, line) => sum + line.transportYen, 0)
  return { count: lines.length, payYen, transportYen, totalYen: payYen + transportYen }
}

// その月に確定した行だけを、確定の早い順に並べる
export function linesInMonth<T extends Pick<StatementLine, 'approvedAt'>>(
  lines: T[],
  yearMonth: YearMonth,
): T[] {
  const { from, to } = tokyoMonthRange(yearMonth)
  return lines
    .filter((line) => line.approvedAt >= from && line.approvedAt < to)
    .sort((a, b) => a.approvedAt - b.approvedAt)
}
