// src/composables/useWebSocket.ts
// ─────────────────────────────────────────────────────────────────────────────
// Композабл для отслеживания прогресса ML-обработки по WebSocket.
// Подключается к эндпоинту сервера: WS /api/v1/ws/procurement/{session_id}?token=<JWT>
// ─────────────────────────────────────────────────────────────────────────────
import { ref, onUnmounted } from 'vue'

export type ProgressStatus = 'idle' | 'processing' | 'completed' | 'error'

export function useWebSocket() {
  // Реактивные переменные для отслеживания состояния обработки на бэкенде
  const progress     = ref(0)
  const status       = ref<ProgressStatus>('idle')
  const message      = ref<string>('')
  const matchedItems = ref<number>(0)
  const totalItems   = ref<number>(0)

  let ws: WebSocket | null = null

  /**
   * Подключение к WebSocket бэкенда:
   * WS /api/v1/ws/procurement/{session_id}?token=<JWT>
   */
  const connect = (sessionId: number, token?: string | null) => {
    disconnect()

    const jwtToken = token || localStorage.getItem('ts_token') || ''
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const apiBase = (import.meta.env.VITE_API_URL || '').trim()
    const envWsBase = (import.meta.env.VITE_WS_URL || '').trim().replace(/\/+$/, '')
    const wsBase = apiBase && envWsBase ? envWsBase : `${protocol}//${window.location.host}`
    const wsUrl = `${wsBase}/api/v1/ws/procurement/${sessionId}?token=${encodeURIComponent(jwtToken)}`

    try {
      progress.value = 0
      status.value = 'processing'
      message.value = ''
      ws = new WebSocket(wsUrl)

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)

          if (data.error) {
            status.value = 'error'
            message.value = data.error
            return
          }

          // Бэкенд отправляет progress_percent (0..100) или progress
          if (data.progress_percent !== undefined) {
            progress.value = Math.round(Number(data.progress_percent))
          } else if (data.progress !== undefined) {
            progress.value = Math.round(Number(data.progress))
          }

          if (data.matched_items !== undefined) {
            matchedItems.value = Number(data.matched_items)
          }
          if (data.total_items !== undefined) {
            totalItems.value = Number(data.total_items)
          }
          if (data.message) {
            message.value = data.message
          }

          // Преобразование статусов бэкенда (PENDING, PROCESSING, COMPLETED, APPROVED, FAILED)
          const rawStatus = String(data.status || '').toUpperCase()
          if (rawStatus === 'COMPLETED' || rawStatus === 'APPROVED') {
            progress.value = 100
            status.value = 'completed'
          } else if (rawStatus === 'FAILED' || rawStatus === 'ERROR') {
            status.value = 'error'
          } else if (rawStatus === 'PROCESSING' || rawStatus === 'PENDING') {
            status.value = 'processing'
          }
        } catch (e) {
          console.error('Ошибка парсинга сообщения от WebSocket:', e)
        }
      }

      ws.onerror = () => {
        status.value = 'error'
        message.value = 'Ошибка WebSocket-соединения с сервером'
      }

      ws.onclose = () => {
        ws = null
      }
    } catch (e) {
      status.value = 'error'
      message.value = 'Не удалось установить WebSocket-соединение'
      console.error('Не удалось инициализировать WebSocket:', e)
    }
  }

  // Закрытие соединения и очистка ресурсов
  const disconnect = () => {
    if (ws) {
      ws.close()
      ws = null
    }
  }

  onUnmounted(() => {
    disconnect()
  })

  return {
    progress,
    status,
    message,
    matchedItems,
    totalItems,
    connect,
    disconnect,
  }
}
