import type { Mission } from '@/domain/mission'
import type { MissionRepository } from '@/domain/repositories'
import type { Clock, IdGenerator } from '../ports'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const SLOT_MS = 20 * MINUTE

type Template = Omit<
  Mission,
  | 'id'
  | 'startsAt'
  | 'endsAt'
  | 'checkinCode'
  | 'companyId'
  | 'closedAt'
  | 'revision'
  | 'transportKind'
  | 'transportYen'
  | 'checklist'
  | 'photoSpots'
  | 'floorAreaM2'
> & {
  // 完了チェックシートと写真を撮る場所（書かなければ無し）
  report?: Pick<Mission, 'checklist' | 'photoSpots'>
  floorAreaM2?: number
  // 交通費（書かなければ出さない）
  transport?: Pick<Mission, 'transportKind' | 'transportYen'>
  startsInMs: number
  durationMs: number
}

const TEMPLATES: Template[] = [
  {
    transport: { transportKind: 'flat', transportYen: 500 },
    report: {
      checklist: ['リネンを全室で交換した', '水回りを拭き上げた', '掃除機をかけた'],
      photoSpots: ['801 号室のベッド'],
    },
    floorAreaM2: 300,
    companyName: 'ホテル ルミエール新宿',
    siteName: '本館 8F',
    address: '東京都新宿区新宿 3-5-6 ルミエール新宿 本館 8 階',
    title: '客室清掃 12 室（ベッドメイク込み）',
    description: 'チェックアウト後の客室清掃です。リネン交換、水回り、掃除機がけまでを担当します。',
    area: '新宿',
    nearestStation: '新宿三丁目',
    walkMinutes: 4,
    lat: 35.6909,
    lng: 139.7046,
    rewardYen: 7800,
    requiredRank: 'B',
    capacity: 3,
    startsInMs: SLOT_MS,
    durationMs: 4 * HOUR,
  },
  {
    transport: { transportKind: 'capped', transportYen: 1000 },
    companyName: 'クリーンワークス渋谷',
    siteName: 'オフィスビル 3〜5F',
    address: '東京都渋谷区道玄坂 1-2-3 渋谷ワークスビル 3 階',
    title: 'オフィス定期清掃（床・ゴミ回収）',
    description: '終業後のオフィスフロア清掃です。ゴミ回収、床のモップがけ、給湯室の拭き上げ。',
    area: '渋谷',
    nearestStation: '渋谷',
    walkMinutes: 7,
    lat: 35.659,
    lng: 139.7016,
    rewardYen: 5200,
    requiredRank: 'C',
    capacity: 2,
    startsInMs: 5 * HOUR,
    durationMs: 3 * HOUR,
  },
  {
    companyName: 'ステイ浅草リバーサイド',
    siteName: '民泊 3 部屋',
    address: '東京都台東区花川戸 1-4-1 リバーサイド浅草 2 階',
    title: '民泊のターンオーバー清掃',
    description:
      '次のゲストの到着までに 3 部屋を仕上げます。写真つきの手順書を現場で確認できます。',
    area: '浅草',
    nearestStation: '浅草',
    walkMinutes: 9,
    lat: 35.7119,
    lng: 139.7966,
    rewardYen: 6400,
    requiredRank: 'C',
    capacity: 1,
    startsInMs: 22 * HOUR,
    durationMs: 3 * HOUR,
  },
  {
    companyName: 'グランドベイ品川',
    siteName: '大浴場・サウナ',
    address: '東京都港区高輪 3-26-27 グランドベイ品川 地下 1 階',
    title: '大浴場の深夜清掃（高圧洗浄あり）',
    description: '営業終了後の浴場清掃です。高圧洗浄機と薬剤を扱うため経験者向けの案件です。',
    area: '品川',
    nearestStation: '品川',
    walkMinutes: 6,
    lat: 35.6285,
    lng: 139.7388,
    rewardYen: 12500,
    requiredRank: 'A',
    capacity: 2,
    startsInMs: 28 * HOUR,
    durationMs: 5 * HOUR,
  },
  {
    companyName: '池袋メディカルモール',
    siteName: 'クリニック共用部',
    address: '東京都豊島区東池袋 1-5-6 池袋メディカルモール 4 階',
    title: '共用部の日常清掃とトイレ清掃',
    description: '待合と廊下、トイレの清掃です。消毒の手順が決まっています。',
    area: '池袋',
    nearestStation: '池袋',
    walkMinutes: 3,
    lat: 35.7295,
    lng: 139.7109,
    rewardYen: 4800,
    requiredRank: 'C',
    capacity: 2,
    startsInMs: 46 * HOUR,
    durationMs: 2 * HOUR,
  },
  {
    companyName: 'ホテル ルミエール新宿',
    siteName: 'スイートフロア',
    address: '東京都新宿区新宿 3-5-6 ルミエール新宿 本館 22 階',
    title: 'スイートルーム特別清掃（検品あり）',
    description: '最上位ランク向けです。仕上げ検品まで 1 人で担当します。',
    area: '新宿',
    nearestStation: '新宿三丁目',
    walkMinutes: 4,
    lat: 35.6909,
    lng: 139.7046,
    rewardYen: 18000,
    requiredRank: 'S',
    capacity: 1,
    startsInMs: 50 * HOUR,
    durationMs: 5 * HOUR,
  },
]

// デモ用: 応募できる案件が少なくなったら、今の時刻を基準に新しい案件を足す
export class ReplenishDemoMissions {
  constructor(
    private readonly missions: MissionRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(): Promise<number> {
    const now = this.clock.now()
    const upcoming = (await this.missions.listNotEnded(now)).filter((m) => m.startsAt > now)
    // 1 時間以内に始まる案件を常に 1 件は置く（到着確認をすぐ試せるようにするため）
    const hasSoon = upcoming.some((m) => m.startsAt - now <= HOUR)
    if (hasSoon) return 0
    // 1 件も無ければ全部、そうでなければすぐ始まる 1 件だけを足す
    const templates = upcoming.length === 0 ? TEMPLATES : TEMPLATES.slice(0, 1)
    // 同時に来たリクエストが同じ案件を二重に作らないよう、ID は時刻の区切りから決める
    // （区切りは「すぐ始まる案件」の開始までの時間と同じ長さなので、開始後は次の区切りの ID になる）
    const slot = Math.floor(now / SLOT_MS)
    const created = templates.map(
      ({ startsInMs, durationMs, transport, report, floorAreaM2, ...rest }, index): Mission => ({
        ...rest,
        transportKind: transport?.transportKind ?? 'none',
        transportYen: transport?.transportYen ?? 0,
        checklist: report?.checklist ?? [],
        photoSpots: report?.photoSpots ?? [],
        floorAreaM2: floorAreaM2 ?? null,
        id: `demo-${slot}-${index}`,
        startsAt: now + startsInMs,
        endsAt: now + startsInMs + durationMs,
        // 到着確認コードは推測できない値にする
        checkinCode: this.ids.next().replace(/-/g, '').slice(0, 6).toUpperCase(),
        companyId: null,
        closedAt: null,
        revision: 0,
      }),
    )
    await this.missions.addMissing(created)
    return created.length
  }
}
