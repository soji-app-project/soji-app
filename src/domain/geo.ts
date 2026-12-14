export interface GeoPoint {
  lat: number
  lng: number
}

// 地図の表示範囲（西・南・東・北の端）
export interface GeoBounds {
  west: number
  south: number
  east: number
  north: number
}

export function isWithinBounds(point: GeoPoint, bounds: GeoBounds): boolean {
  return (
    point.lat >= bounds.south &&
    point.lat <= bounds.north &&
    point.lng >= bounds.west &&
    point.lng <= bounds.east
  )
}

const EARTH_RADIUS_KM = 6371

// 2 点間の直線距離（球面上の距離）
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const rad = (deg: number): number => (deg * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h))
}
