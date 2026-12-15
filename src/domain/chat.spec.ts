import { describe, expect, it } from 'vitest'
import { canSendMessage, countUnread, judgeMessage, MAX_MESSAGE_LENGTH, readUpTo } from './chat'

const chat = {
  status: 'applied' as const,
  sender: 'worker' as const,
  kind: 'chat' as const,
  category: null,
  body: '当日はよろしくお願いします',
  hasPhoto: false,
}
const irregular = {
  status: 'working' as const,
  sender: 'worker' as const,
  kind: 'irregular' as const,
  category: 'dirty' as const,
  body: '浴室の汚れが想定よりひどいです',
  hasPhoto: true,
}

describe('canSendMessage', () => {
  it('正常系: 応募済み・作業中・承認待ちの場合、送れること', () => {
    expect(canSendMessage('applied')).toBe(true)
    expect(canSendMessage('working')).toBe(true)
    expect(canSendMessage('completed')).toBe(true)
  })

  it('異常系: 確定・取り消し・無断欠勤のあとは送れないこと', () => {
    expect(canSendMessage('approved')).toBe(false)
    expect(canSendMessage('cancelled')).toBe(false)
    expect(canSendMessage('no_show')).toBe(false)
  })
})

describe('judgeMessage', () => {
  it('正常系: 応募済みのワーカーまたは企業が文を送る場合、決まりに合うこと', () => {
    expect(judgeMessage(chat)).toBeNull()
    expect(judgeMessage({ ...chat, sender: 'company' })).toBeNull()
  })

  it('境界値: 上限ちょうどの長さは送れ、1 文字超えると MESSAGE_TOO_LONG になること', () => {
    expect(judgeMessage({ ...chat, body: 'あ'.repeat(MAX_MESSAGE_LENGTH) })).toBeNull()
    expect(judgeMessage({ ...chat, body: 'あ'.repeat(MAX_MESSAGE_LENGTH + 1) })).toBe(
      'MESSAGE_TOO_LONG',
    )
  })

  it('異常系: 空白だけの文の場合、MESSAGE_EMPTY になること', () => {
    expect(judgeMessage({ ...chat, body: '  \n ' })).toBe('MESSAGE_EMPTY')
  })

  it('異常系: 確定したあとに送ろうとした場合、CHAT_CLOSED になること', () => {
    expect(judgeMessage({ ...chat, status: 'approved' })).toBe('CHAT_CLOSED')
  })

  it('異常系: ふつうの連絡に種類や写真を付けた場合、BAD_REQUEST になること', () => {
    expect(judgeMessage({ ...chat, category: 'dirty' })).toBe('BAD_REQUEST')
    expect(judgeMessage({ ...chat, hasPhoto: true })).toBe('BAD_REQUEST')
  })

  it('正常系: 作業中のワーカーが種類を選んで想定外の報告を出す場合、決まりに合うこと', () => {
    expect(judgeMessage(irregular)).toBeNull()
  })

  it('正常系: 想定外の報告は、写真だけ・文だけでも出せること', () => {
    expect(judgeMessage({ ...irregular, body: '' })).toBeNull()
    expect(judgeMessage({ ...irregular, hasPhoto: false })).toBeNull()
  })

  it('異常系: 想定外の報告に文も写真も無い場合、MESSAGE_EMPTY になること', () => {
    expect(judgeMessage({ ...irregular, body: '', hasPhoto: false })).toBe('MESSAGE_EMPTY')
  })

  it('異常系: 企業が出す・作業中でない・種類が無い想定外の報告は、BAD_REQUEST になること', () => {
    expect(judgeMessage({ ...irregular, sender: 'company' })).toBe('BAD_REQUEST')
    expect(judgeMessage({ ...irregular, status: 'applied' })).toBe('BAD_REQUEST')
    expect(judgeMessage({ ...irregular, category: null })).toBe('BAD_REQUEST')
  })
})

describe('judgeMessage（優先と見えない文字）', () => {
  it('境界値: 確定のあとに企業が想定外の報告を出そうとした場合、CHAT_CLOSED を先に返すこと', () => {
    expect(judgeMessage({ ...irregular, sender: 'company', status: 'approved' })).toBe(
      'CHAT_CLOSED',
    )
  })

  it('正常系: 改行とタブを含む文は送れること', () => {
    expect(judgeMessage({ ...chat, body: '1 行目\n\t2 行目' })).toBeNull()
  })

  it('異常系: 見えない文字・向きを変える文字・制御文字を含む文は、BAD_REQUEST になること', () => {
    for (const hidden of ['\u200b', '\u202e', '\u0000', '\u0007', '\ufeff'])
      expect(judgeMessage({ ...chat, body: `こんにちは${hidden}` })).toBe('BAD_REQUEST')
  })
})

describe('readUpTo', () => {
  it('正常系: 相手が送った連絡のうち最新の時刻を返すこと', () => {
    const messages = [
      { sender: 'company' as const, createdAt: 100 },
      { sender: 'company' as const, createdAt: 300 },
      { sender: 'worker' as const, createdAt: 400 },
    ]
    expect(readUpTo(messages, 'worker')).toBe(300)
  })

  it('境界値: 相手の連絡が無い場合、null を返すこと', () => {
    expect(readUpTo([{ sender: 'worker', createdAt: 100 }], 'worker')).toBeNull()
  })
})

describe('countUnread', () => {
  const messages = [
    { sender: 'company' as const, createdAt: 100 },
    { sender: 'worker' as const, createdAt: 200 },
    { sender: 'company' as const, createdAt: 300 },
  ]

  it('正常系: 一度も開いていない場合、相手が送った数を返すこと', () => {
    expect(countUnread(messages, 'worker', null)).toBe(2)
    expect(countUnread(messages, 'company', null)).toBe(1)
  })

  it('正常系: 開いたあとに相手が送ったものだけを数えること', () => {
    expect(countUnread(messages, 'worker', 100)).toBe(1)
  })

  it('境界値: 最後の連絡と同じ時刻に開いた場合、0 を返すこと', () => {
    expect(countUnread(messages, 'worker', 300)).toBe(0)
  })
})
