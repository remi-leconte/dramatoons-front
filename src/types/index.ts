export * from './user'
export * from './webtoon'
export * from './progress'

export interface HydraView {
  first?: string
  last?: string
  next?: string
  previous?: string
}

export interface HydraCollection<T> {
  member: T[]
  totalItems: number
  view?: HydraView
}
