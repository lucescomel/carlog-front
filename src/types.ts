export type Unit = 'km' | 'mi'
export type Currency = '€' | '$' | '£'
export type Theme = 'light' | 'dark' | 'system'

export type Vehicle = {
  id: string
  name: string
  make?: string
  model?: string
  year?: number
  plate?: string
  vin?: string
  odometer?: number
  createdAt: number
  updatedAt: number
}

export type ServiceType =
  | 'Vidange'
  | 'Freins'
  | 'Pneus'
  | 'Contrôle technique'
  | 'Filtre'
  | 'Batterie'
  | 'Courroie'
  | 'Autre'

export type ServiceRecord = {
  id: string
  vehicleId: string
  type: ServiceType
  customType?: string
  date: string // ISO YYYY-MM-DD
  mileage: number
  cost?: number
  notes?: string
  nextDueMileage?: number
  nextDueDate?: string // ISO date
  createdAt: number
  updatedAt: number
}

export type Settings = {
  unit: Unit
  currency: Currency
  theme: Theme
}

export type DB = {
  version: number
  vehicles: Vehicle[]
  records: ServiceRecord[]
  settings: Settings
}