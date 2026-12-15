import type { AssignmentStatus } from './assignment'

// ワーカーと、その案件を掲載した企業とのやり取り（応募 1 件につき 1 本）
export type ChatSide = 'worker' | 'company'

// chat: ふつうの連絡 / irregular: 現場で想定外のことが起きたときの報告（ワーカーだけが出せる）
export const MESSAGE_KINDS = ['chat', 'irregular'] as const
export type MessageKind = (typeof MESSAGE_KINDS)[number]

// 想定外の報告の種類。dirty: 汚れがひどい / overtime: 時間が足りない・延長したい / other: その他
export const IRREGULAR_CATEGORIES = ['dirty', 'overtime', 'other'] as const
export type IrregularCategory = (typeof IRREGULAR_CATEGORIES)[number]

export const MAX_MESSAGE_LENGTH = 500
// やり取り 1 本に入る連絡の数の上限（送り続けて画面と DB を重くさせないため）
export const MAX_MESSAGES_PER_THREAD = 200

// 連絡を送れる応募の状態（応募してから承認されるまで）
export const CHAT_OPEN_STATUSES: readonly AssignmentStatus[] = ['applied', 'working', 'completed']
// 想定外の報告を出せる応募の状態（作業中だけ）
export const IRREGULAR_OPEN_STATUSES: readonly AssignmentStatus[] = ['working']

// その種類の連絡を送れる応募の状態
export function sendableStatuses(kind: MessageKind): readonly AssignmentStatus[] {
  return kind === 'irregular' ? IRREGULAR_OPEN_STATUSES : CHAT_OPEN_STATUSES
}

// 見えない文字と、文字の並ぶ向きを変える文字の範囲（改行とタブ以外の制御文字を含む）
const HIDDEN_RANGES: readonly (readonly [number, number])[] = [
  [0x00, 0x08],
  [0x0b, 0x0c],
  [0x0e, 0x1f],
  [0x7f, 0x9f],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2066, 0x2069],
  [0xfeff, 0xfeff],
]

function hasHiddenChars(text: string): boolean {
  return [...text].some((ch) => {
    const code = ch.codePointAt(0) ?? 0
    return HIDDEN_RANGES.some(([from, to]) => code >= from && code <= to)
  })
}

export interface Message {
  id: string
  assignmentId: string
  sender: ChatSide
  kind: MessageKind
  // 想定外の報告のときだけ入る
  category: IrregularCategory | null
  body: string
  // 一緒に送った写真（報告用の写真）
  photoId: string | null
  createdAt: number
}

export function isChatSide(value: string): value is ChatSide {
  return value === 'worker' || value === 'company'
}

export function isMessageKind(value: string): value is MessageKind {
  return (MESSAGE_KINDS as readonly string[]).includes(value)
}

export function isIrregularCategory(value: string): value is IrregularCategory {
  return (IRREGULAR_CATEGORIES as readonly string[]).includes(value)
}

// 連絡を送れるのは、応募してから承認されるまで（取り消し・無断欠勤・確定のあとは読むだけ）
export function canSendMessage(status: AssignmentStatus): boolean {
  return CHAT_OPEN_STATUSES.includes(status)
}

export type MessageError =
  'CHAT_CLOSED' | 'MESSAGE_EMPTY' | 'MESSAGE_TOO_LONG' | 'THREAD_FULL' | 'BAD_REQUEST'

// 送ろうとしている連絡が決まりに合っているか（合っていれば null）
export function judgeMessage(input: {
  status: AssignmentStatus
  sender: ChatSide
  kind: MessageKind
  category: IrregularCategory | null
  body: string
  hasPhoto: boolean
}): MessageError | null {
  if (!canSendMessage(input.status)) return 'CHAT_CLOSED'
  if (hasHiddenChars(input.body)) return 'BAD_REQUEST'
  const body = input.body.trim()
  if (input.kind === 'irregular') {
    // 想定外の報告は、作業中のワーカーだけが、種類を選んで出す。文か写真のどちらかは要る
    if (
      input.sender !== 'worker' ||
      !IRREGULAR_OPEN_STATUSES.includes(input.status) ||
      input.category === null
    )
      return 'BAD_REQUEST'
    if (body === '' && !input.hasPhoto) return 'MESSAGE_EMPTY'
  } else {
    // ふつうの連絡に、種類と写真は付けない
    if (input.category !== null || input.hasPhoto) return 'BAD_REQUEST'
    if (body === '') return 'MESSAGE_EMPTY'
  }
  if (body.length > MAX_MESSAGE_LENGTH) return 'MESSAGE_TOO_LONG'
  return null
}

// やり取りを開いたときに記録する「ここまで読んだ」時刻: 見せた連絡のうち、相手が送った最新のもの
// （相手の連絡が無ければ null。いまの時刻を使うと、表示の直前に届いた連絡を読まないまま既読にしてしまう）
export function readUpTo(
  messages: Pick<Message, 'sender' | 'createdAt'>[],
  reader: ChatSide,
): number | null {
  const times = messages.filter((m) => m.sender !== reader).map((m) => m.createdAt)
  return times.length === 0 ? null : Math.max(...times)
}

// まだ読んでいない連絡の数（相手が送ったもののうち、最後に開いた時刻より後のもの）
export function countUnread(
  messages: Pick<Message, 'sender' | 'createdAt'>[],
  reader: ChatSide,
  readAt: number | null,
): number {
  return messages.filter((m) => m.sender !== reader && (readAt === null || m.createdAt > readAt))
    .length
}
