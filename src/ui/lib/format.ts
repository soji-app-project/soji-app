const yen = new Intl.NumberFormat('ja-JP')
const dayFormat = new Intl.DateTimeFormat('ja-JP', {
  month: 'numeric',
  day: 'numeric',
  weekday: 'short',
  timeZone: 'Asia/Tokyo',
})
const timeFormat = new Intl.DateTimeFormat('ja-JP', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Tokyo',
})

export const formatYen = (value: number): string => `¥${yen.format(value)}`
// 交通費の出し方を 1 行の言葉にする（出さない案件は null）
export function transportLabel(mission: {
  transportKind: 'none' | 'flat' | 'capped'
  transportYen: number
}): string | null {
  if (mission.transportKind === 'flat') return `一律 ${formatYen(mission.transportYen)}`
  if (mission.transportKind === 'capped') return `実費（上限 ${formatYen(mission.transportYen)}）`
  return null
}

export const formatDay = (at: number): string => dayFormat.format(at)
export const formatTime = (at: number): string => timeFormat.format(at)
export const formatTimeRange = (startsAt: number, endsAt: number): string =>
  `${formatTime(startsAt)}–${formatTime(endsAt)}`

const tokyoParts = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Tokyo',
})

// 入力欄で使う日付（YYYY-MM-DD）と時刻（HH:MM）を、端末の時間帯に関係なく日本時間として扱う
export function tokyoInputToEpoch(date: string, time: string): number {
  return Date.parse(`${date}T${time}:00+09:00`)
}

export function epochToTokyoInput(at: number): { date: string; time: string } {
  const part = Object.fromEntries(tokyoParts.formatToParts(at).map((p) => [p.type, p.value]))
  return { date: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}` }
}

// 開始までの残り時間を短い言葉にする
export function formatUntil(at: number, now: number): string {
  const minutes = Math.ceil((at - now) / 60_000)
  if (minutes <= 0) return '開始済み'
  if (minutes < 60) return `あと ${minutes} 分`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `あと ${hours} 時間`
  return `あと ${Math.floor(hours / 24)} 日`
}

// 時間の長さを「1 時間 05 分」「5 分」の形にする（分は切り捨て）
export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000))
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h > 0 ? `${h} 時間 ${String(m).padStart(2, '0')} 分` : `${m} 分`
}

// 残り時間を「15 分 01 秒」の形にする（時刻と見間違えないよう単位を付ける）
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = String(Math.floor(total / 60))
  const s = String(total % 60).padStart(2, '0')
  return `${m} 分 ${s} 秒`
}

// QR の中身（URL またはコードそのもの）から到着確認コードを取り出す（取り出せなければ空文字）
export function extractCheckinCode(scanned: string): string {
  const text = scanned.trim()
  if (/^https?:\/\//i.test(text)) {
    // URL のときは c の値だけを採る（SOJI の QR でなければ空を返す）
    try {
      return (new URL(text).searchParams.get('c') ?? '').trim().toUpperCase()
    } catch {
      return ''
    }
  }
  return text.toUpperCase()
}

// 現場の場所を Google マップで開く URL（API キーは要らない。道順は地図アプリの側で調べてもらう）
// 施設名と住所で探してもらい、地図の側に名前と住所が出るようにする。住所が無い案件だけ緯度と経度で開く
export function placeUrl(place: {
  companyName: string
  address: string
  lat: number
  lng: number
}): string {
  const query = place.address
    ? `${place.companyName} ${place.address}`
    : `${place.lat},${place.lng}`
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}
