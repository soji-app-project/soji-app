// 時刻と ID はテストで固定できるように外から渡す
export interface Clock {
  now(): number
}

export interface IdGenerator {
  next(): string
}
