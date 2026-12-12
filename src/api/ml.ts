// src/api/ml.ts
import { apiClient } from './client'

export type TrainingStatusEnum = 'PENDING' | 'RUNNING' | 'TRAINING' | 'COMPLETED' | 'FAILED'

export interface DatasetPairSchema {
  query: string
  positive_passage: string
}

export interface TrainingJobCreate {
  model_name: string
  model_version: string
  base_model: string
  epochs: number
  batch_size: number
  learning_rate: number
  val_split: number
  use_feedback_log: boolean
  dataset?: DatasetPairSchema[] | null
}

export interface TrainingJobResponse {
  id: number
  user_id?: number | null
  model_name: string
  model_version: string
  base_model: string
  batch_size: number
  epochs: number
  learning_rate: number
  val_split: number
  dataset_size: number
  status: TrainingStatusEnum | string
  s3_uri?: string | null
  autotest_accuracy?: number | null
  telemetry?: Array<Record<string, unknown>> | null
  model_metadata?: Record<string, unknown> | null
  is_active: boolean
  error_message?: string | null
  created_at: string
  completed_at?: string | null
}

export interface MLModelsResponse {
  active_model_uri: string | null
  s3_configured: boolean
  s3_bucket?: string | null
  registry: TrainingJobResponse[]
  s3_objects: Array<Record<string, unknown>>
}

export interface ModelActivateResponse {
  job_id: number
  model_name: string
  model_version: string
  active_model_uri: string
  message: string
}

export const mlApi = {
  /**
   * Активная модель ИИ и реестр обученных версий -> GET /api/v1/ml/models
   */
  async getModels(): Promise<MLModelsResponse> {
    const { data } = await apiClient.get<MLModelsResponse>('/api/v1/ml/models')
    return data
  },

  /**
   * Список задач обучения TradeSync-Trainer -> GET /api/v1/ml/jobs
   */
  async listJobs(skip = 0, limit = 50): Promise<TrainingJobResponse[]> {
    const { data } = await apiClient.get<TrainingJobResponse[]>('/api/v1/ml/jobs', {
      params: { skip, limit },
    })
    return data
  },

  /**
   * Запуск обучения модели TradeSync-Trainer -> POST /api/v1/ml/train
   */
  async startTraining(payload: TrainingJobCreate): Promise<TrainingJobResponse> {
    const { data } = await apiClient.post<TrainingJobResponse>('/api/v1/ml/train', payload)
    return data
  },

  /**
   * Запуск обучения модели с загрузкой файла датасета (.csv/.xlsx) -> POST /api/v1/ml/train/upload
   */
  async startTrainingWithFile(
    file: File,
    params: Omit<TrainingJobCreate, 'dataset'>,
  ): Promise<TrainingJobResponse> {
    const formData = new FormData()
    formData.append('dataset_file', file)
    formData.append('model_name', params.model_name)
    formData.append('model_version', params.model_version)
    formData.append('base_model', params.base_model)
    formData.append('batch_size', String(params.batch_size))
    formData.append('epochs', String(params.epochs))
    formData.append('learning_rate', String(params.learning_rate))
    formData.append('val_split', String(params.val_split))
    formData.append('use_feedback_log', String(params.use_feedback_log))

    const { data } = await apiClient.post<TrainingJobResponse>('/api/v1/ml/train/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return data
  },

  /**
   * Скачивание текущего обучающего датасета из БД в формате CSV -> GET /api/v1/ml/dataset?format=csv
   */
  async downloadDatasetCsv(): Promise<Blob> {
    const { data } = await apiClient.get('/api/v1/ml/dataset', {
      params: { format: 'csv' },
      responseType: 'blob',
    })
    return data
  },

  /**
   * Активация обученной модели на сервере ИИ -> POST /api/v1/ml/models/{job_id}/activate
   */
  async activateModel(jobId: number): Promise<ModelActivateResponse> {
    const { data } = await apiClient.post<ModelActivateResponse>(
      `/api/v1/ml/models/${jobId}/activate`,
    )
    return data
  },
}
