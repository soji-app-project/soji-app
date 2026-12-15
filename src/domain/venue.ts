// 企業が登録する店舗（清掃する施設）。案件はここから場所の情報を写して作る
export interface Venue {
  id: string
  companyId: string
  // 施設の名前（ワーカーの画面と地図の検索語に出る）
  name: string
  // 建物名と階まで含めた住所
  address: string
  area: string
  nearestStation: string
  walkMinutes: number
  lat: number
  lng: number
  createdAt: number
}
