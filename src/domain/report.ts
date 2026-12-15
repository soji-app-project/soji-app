// 現場での報告: 完了チェックシートと、作業前・作業後の写真
// （企業が案件に項目と撮る場所を決め、ワーカーが退勤までに埋める）

export const MAX_CHECKLIST_ITEMS = 20
export const MAX_PHOTO_SPOTS = 6
export const MAX_ITEM_LENGTH = 60
// 1 枚の大きさの上限（画面の側で縮めてから送る。D1 の 1 行の上限より十分小さくする）
export const MAX_PHOTO_BYTES = 600_000
// 1 つの応募に付けられる報告用の写真の枚数の上限
// （作業前・作業後の写真は、場所ごとに 1 枚ずつで置き換えるので、場所の数の 2 倍を超えない）
export const MAX_ISSUE_PHOTOS = 12
// 保存している写真の合計の上限。超えたら新しい写真だけを断る（DB の容量を埋めて全体を止めさせないため）
export const MAX_TOTAL_PHOTO_BYTES = 200_000_000
export const PHOTO_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

// before: 作業前 / after: 作業後 / issue: 想定外の汚れなどの報告
export const PHOTO_KINDS = ['before', 'after', 'issue'] as const
export type PhotoKind = (typeof PHOTO_KINDS)[number]

export function isPhotoKind(value: string): value is PhotoKind {
  return (PHOTO_KINDS as readonly string[]).includes(value)
}

// 写真 1 枚の記録（画像そのものは別に持つ）
export interface Photo {
  id: string
  assignmentId: string
  kind: PhotoKind
  // 企業が決めた「撮る場所」の番号（0 始まり）。場所を決めていない写真は null
  spot: number | null
  contentType: string
  bytes: number
  createdAt: number
}

// 入力された項目の並びを、保存する形に整える（前後の空白を除き、空の行と重複を落とす）
export function normalizeItems(items: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of items) {
    const item = raw.trim()
    if (item === '' || seen.has(item)) continue
    seen.add(item)
    result.push(item)
  }
  return result
}

export type ReportPlanError = 'CHECKLIST_OUT_OF_RANGE' | 'PHOTO_SPOTS_OUT_OF_RANGE'

// 企業が決めたチェックシートと撮る場所が、数と長さの決まりに合っているか（合っていれば null）
export function judgeReportPlan(plan: {
  checklist: string[]
  photoSpots: string[]
}): ReportPlanError | null {
  const tooLong = (items: string[]): boolean => items.some((i) => i.length > MAX_ITEM_LENGTH)
  if (plan.checklist.length > MAX_CHECKLIST_ITEMS || tooLong(plan.checklist))
    return 'CHECKLIST_OUT_OF_RANGE'
  if (plan.photoSpots.length > MAX_PHOTO_SPOTS || tooLong(plan.photoSpots))
    return 'PHOTO_SPOTS_OUT_OF_RANGE'
  return null
}

// 画像の先頭のバイトから形式を見分ける（対応する 3 種類のどれでもなければ null）
export function detectImageType(data: Uint8Array): string | null {
  const starts = (bytes: number[], offset = 0): boolean =>
    bytes.every((b, i) => data[offset + i] === b)
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (starts([0x89, 0x50, 0x4e, 0x47])) return 'image/png'
  // RIFF....WEBP
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp'
  return null
}

export type PhotoAddError =
  | 'BAD_REQUEST'
  | 'PHOTO_TOO_LARGE'
  | 'PHOTO_TYPE_UNSUPPORTED'
  | 'TOO_MANY_PHOTOS'
  | 'PHOTO_STORAGE_FULL'

// 写真を足せるか（足せれば null）
// - 作業前・作業後の写真は、企業が決めた場所のどれかに付ける（同じ場所の前の 1 枚を置き換える）
// - 報告用の写真は場所を持たず、枚数に上限がある
// - 申告された形式が対応する 3 種類のどれかで、中身の先頭もその形式である
export function judgePhotoAdd(input: {
  kind: PhotoKind
  spot: number | null
  // その案件で企業が決めた「撮る場所」の数
  spotCount: number
  contentType: string
  // 中身の先頭から見分けた形式
  detectedType: string | null
  bytes: number
  // すでにある報告用の写真の枚数
  issueCount: number
  // 保存している写真の合計の大きさ
  totalBytes: number
}): PhotoAddError | null {
  const spotOk =
    input.kind === 'issue'
      ? input.spot === null
      : input.spot !== null &&
        Number.isInteger(input.spot) &&
        input.spot >= 0 &&
        input.spot < input.spotCount
  if (!spotOk) return 'BAD_REQUEST'
  if (
    !(PHOTO_CONTENT_TYPES as readonly string[]).includes(input.contentType) ||
    input.detectedType !== input.contentType
  )
    return 'PHOTO_TYPE_UNSUPPORTED'
  if (input.bytes <= 0 || input.bytes > MAX_PHOTO_BYTES) return 'PHOTO_TOO_LARGE'
  if (input.kind === 'issue' && input.issueCount >= MAX_ISSUE_PHOTOS) return 'TOO_MANY_PHOTOS'
  if (input.totalBytes + input.bytes > MAX_TOTAL_PHOTO_BYTES) return 'PHOTO_STORAGE_FULL'
  return null
}

// 撮る場所のうち、その種類の写真がまだ無い場所の番号
export function missingSpots(
  spotCount: number,
  photos: Pick<Photo, 'kind' | 'spot'>[],
  kind: 'before' | 'after',
): number[] {
  const taken = new Set(photos.filter((p) => p.kind === kind).map((p) => p.spot))
  return Array.from({ length: spotCount }, (_, i) => i).filter((i) => !taken.has(i))
}

// チェックした項目の番号を、項目の数に合わせて整える（範囲外と重複を落として小さい順に）
export function normalizeChecked(itemCount: number, checked: number[]): number[] {
  return [...new Set(checked)]
    .filter((i) => Number.isInteger(i) && i >= 0 && i < itemCount)
    .sort((a, b) => a - b)
}

export type ReportError = 'CHECKLIST_INCOMPLETE' | 'PHOTOS_MISSING'

// 「すべてやり切った」と申告できるか（できれば null）
// - チェックシートの全項目にチェックが入っている
// - 撮る場所のすべてに、作業前と作業後の写真がある
// 「途中で終える」は、報告が欠けていても申告できる
export function judgeDoneReport(input: {
  checklist: string[]
  photoSpots: string[]
  checked: number[]
  photos: Pick<Photo, 'kind' | 'spot'>[]
}): ReportError | null {
  const checked = normalizeChecked(input.checklist.length, input.checked)
  if (checked.length < input.checklist.length) return 'CHECKLIST_INCOMPLETE'
  const spots = input.photoSpots.length
  if (
    missingSpots(spots, input.photos, 'before').length > 0 ||
    missingSpots(spots, input.photos, 'after').length > 0
  )
    return 'PHOTOS_MISSING'
  return null
}
