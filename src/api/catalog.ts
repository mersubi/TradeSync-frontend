// src/api/catalog.ts
import { apiClient } from './client'

export interface TireCatalogItem {
  id: number
  sku: string
  width_mm: number
  profile_ratio: number
  diameter_inch: number
  construction_type_code?: string | null
  load_index_code?: number | null
  speed_index_code?: string | null
  seasonality_id?: number | null
  tread_pattern_id?: number | null
  pattern_id?: number | null
  search_text?: string | null
  pattern_name?: string | null
  manufacturer_name?: string | null
  seasonality_name?: string | null
}

export interface TireCatalogCreatePayload {
  sku: string
  width_mm: number
  profile_ratio: number
  diameter_inch: number
  load_index_code?: number | null
  speed_index_code?: string | null
  pattern_id?: number | null
  seasonality_id?: number | null
  construction_type_code?: string | null
  tread_pattern_id?: number | null
  search_text?: string | null
}

export type TireCatalogUpdatePayload = Partial<TireCatalogCreatePayload>

export interface CatalogPatternRef {
  id: number
  name: string
  manufacturer_id?: number
  manufacturer_name?: string | null
  seasonality_id?: number | null
}

export interface CatalogSeasonalityRef {
  id: number
  name: string
}

export interface CatalogLoadIndexRef {
  code: number
  max_load_kg?: number
}

export interface CatalogSpeedIndexRef {
  code: string
  max_speed_kmh?: number
}

export interface CatalogReferences {
  patterns: CatalogPatternRef[]
  seasonalities: CatalogSeasonalityRef[]
  load_indices: CatalogLoadIndexRef[]
  speed_indices: CatalogSpeedIndexRef[]
  manufacturers?: Array<{ id: number; name: string; country?: string | null }>
  construction_types?: Array<{ code: string; name: string }>
  tread_patterns?: Array<{ id: number; name: string }>
}

export interface CatalogListParams {
  search?: string
  skip?: number
  limit?: number
}

export const catalogApi = {
  /**
   * Список эталонных шин предприятия -> GET /api/v1/catalog/tires
   */
  async listTires(params: CatalogListParams = {}): Promise<TireCatalogItem[]> {
    const query: Record<string, string | number> = {
      skip: params.skip ?? 0,
      limit: params.limit ?? 100,
    }
    const trimmed = params.search?.trim()
    if (trimmed) {
      query.search = trimmed
    }

    const { data } = await apiClient.get<TireCatalogItem[] | { items: TireCatalogItem[] }>(
      '/api/v1/catalog/tires',
      { params: query },
    )
    return Array.isArray(data) ? data : (data?.items ?? [])
  },

  /**
   * Справочники каталога шин -> GET /api/v1/catalog/references
   */
  async getReferences(): Promise<CatalogReferences> {
    const { data } = await apiClient.get<CatalogReferences>('/api/v1/catalog/references')
    return {
      patterns: data?.patterns ?? [],
      seasonalities: data?.seasonalities ?? [],
      load_indices: data?.load_indices ?? [],
      speed_indices: data?.speed_indices ?? [],
      manufacturers: data?.manufacturers ?? [],
      construction_types: data?.construction_types ?? [],
      tread_patterns: data?.tread_patterns ?? [],
    }
  },

  /**
   * Добавление шины в каталог -> POST /api/v1/catalog/tires
   */
  async createTire(payload: TireCatalogCreatePayload): Promise<TireCatalogItem> {
    const { data } = await apiClient.post<TireCatalogItem>('/api/v1/catalog/tires', payload)
    return data
  },

  /**
   * Обновление шины в каталоге -> PATCH /api/v1/catalog/tires/{tire_id}
   */
  async updateTire(tireId: number, payload: TireCatalogUpdatePayload): Promise<TireCatalogItem> {
    const { data } = await apiClient.patch<TireCatalogItem>(
      `/api/v1/catalog/tires/${tireId}`,
      payload,
    )
    return data
  },

  /**
   * Удаление шины из каталога -> DELETE /api/v1/catalog/tires/{tire_id}
   */
  async deleteTire(tireId: number): Promise<void> {
    await apiClient.delete(`/api/v1/catalog/tires/${tireId}`)
  },
}
