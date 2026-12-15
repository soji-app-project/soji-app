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
  UNAUTHORIZED: 'ログインの有効期限が切れました。もう一度ログインしてください',
  INVITE_REQUIRED: '登録コードが正しくありません。運営からお知らせしたコードをご確認ください',
  EMAIL_TAKEN: 'このメールアドレスはすでに登録されています',
  INVALID_CREDENTIALS: 'メールアドレスまたはパスワードが正しくありません',
  LOCKED: '続けて間違えたため、ログインを一時的に止めています。15 分ほど待ってからお試しください',
  HAS_APPLICANTS: 'すでに応募した方がいるため、内容を変更できません',
  START_TOO_SOON: '開始時刻は、いまから 1 時間以上あとにしてください',
  DURATION_OUT_OF_RANGE: '作業時間は 30 分以上 6 時間以内にしてください',
  REWARD_BELOW_MINIMUM: '報酬が、時給に直したときの下限を下回っています',
  CAPACITY_OUT_OF_RANGE: '募集する人数は 1〜20 名にしてください',
  TRANSPORT_OUT_OF_RANGE: '交通費は 1 円以上 5,000 円以内にしてください',
  DEMO_LIMIT:
    '見本の企業では、店舗の登録はできず、同時に掲載できる案件は 10 件までです。用意してある店舗をお使いください',
  CHANGED: '案件の内容が変更されました。内容を確かめてから、もう一度お試しください',
  INTERNAL: '通信に失敗しました。電波の良い場所でもう一度お試しください',
}

export function messageFor(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code: ErrorCode }).code
      : 'INTERNAL'
  return MESSAGES[code] ?? MESSAGES.INTERNAL
}
