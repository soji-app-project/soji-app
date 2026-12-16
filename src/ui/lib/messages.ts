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
  SEEDED_MISSION: '自動で用意される見本の案件は、変更も締め切りもできません',
  START_TOO_SOON: '開始時刻は、いまから 1 時間以上あとにしてください',
  DURATION_OUT_OF_RANGE: '作業時間は 30 分以上 6 時間以内にしてください',
  REWARD_BELOW_MINIMUM: '報酬が、時給に直したときの下限を下回っています',
  CAPACITY_OUT_OF_RANGE: '募集する人数は 1〜20 名にしてください',
  TRANSPORT_OUT_OF_RANGE: '交通費は 1 円以上 5,000 円以内にしてください',
  DEMO_LIMIT:
    '見本の企業では、店舗の登録はできず、同時に掲載できる案件は 10 件までです。用意してある店舗をお使いください',
  FLOOR_AREA_OUT_OF_RANGE: '広さは 1〜100,000 平方メートルの整数で入力してください',
  CHECKLIST_OUT_OF_RANGE: 'チェックシートは 20 項目まで、1 項目は 60 文字までにしてください',
  PHOTO_SPOTS_OUT_OF_RANGE: '写真を撮る場所は 6 か所まで、1 か所は 60 文字までにしてください',
  CHECKLIST_INCOMPLETE:
    'チェックシートにチェックの無い項目があります。残っている場合は「途中で終える」を選んでください',
  PHOTOS_MISSING:
    '作業前・作業後の写真がそろっていません。撮れない場合は「途中で終える」を選んでください',
  PHOTO_TOO_LARGE: '写真が大きすぎます。もう一度撮り直してください',
  PHOTO_TYPE_UNSUPPORTED: 'この形式の画像は送れません。カメラで撮った写真を選んでください',
  TOO_MANY_PHOTOS: '報告用の写真は 12 枚までです',
  PHOTO_STORAGE_FULL: 'いまは写真を受け付けられません。時間をおいてもう一度お試しください',
  CHAT_CLOSED: 'この案件は確定または取り消し済みのため、連絡を送れません',
  MESSAGE_EMPTY: '連絡の内容を入力してください',
  NO_FAVORITE_WORKERS:
    'お気に入りに登録したワーカーがいません。作業した方の行の「お気に入りに登録する」から登録できます',
  FAVORITE_WORKERS_FULL:
    'お気に入りのワーカーは 100 名までです。どなたかを外してから登録してください',
  THREAD_FULL: 'この案件の連絡は 200 件に達したため、これ以上送れません',
  MESSAGE_TOO_LONG: '連絡は 500 文字までにしてください',
  STAMINA_CHANGE_OUT_OF_RANGE: 'スタミナは 1 回に 1〜100 の幅で、0 以外の整数で動かしてください',
  NOTE_TOO_LONG: 'メモは 200 文字までにしてください',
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
