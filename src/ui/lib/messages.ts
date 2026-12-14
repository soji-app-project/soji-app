import type { ErrorCode } from '@/contract/api'

// エラーコードを画面の文言に直す
const MESSAGES: Record<ErrorCode, string> = {
  NOT_FOUND: '見つかりませんでした',
  BAD_REQUEST: '入力内容を確認してください',
  CLOSED: 'この案件の受付は終了しました',
  ALREADY_APPLIED: 'この案件には応募済みです',
  WITHDRAWN: '一度取り消した案件には応募し直せません',
  TIME_OVERLAP: '出撃予定のミッションと時間が重なっています',
  TOO_LATE: '開始時刻を過ぎたため取り消せません',
  RANK_TOO_LOW: 'ランクが足りません',
  FULL: '満員になりました',
  INVALID_STATUS: 'この操作は今はできません。画面を更新してください',
  WRONG_CODE: 'コードが違います。QR を読み取り直すか、コードを確かめて入力し直してください',
  TOO_EARLY: '到着の受付は開始 30 分前からです',
  ENDED: 'この案件は終了しました',
  INTERNAL: '通信に失敗しました。電波の良い場所でもう一度お試しください',
}

export function messageFor(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code: ErrorCode }).code
      : 'INTERNAL'
  return MESSAGES[code] ?? MESSAGES.INTERNAL
}
