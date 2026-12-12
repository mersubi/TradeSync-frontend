<!-- src/views/MLTrainerView.vue
     Управление обучением Bi-Encoder в TradeSync-Trainer и переключением активной модели S3
     (доступно для admin и full_admin).
-->
<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { mlApi, type TrainingJobResponse, type MLModelsResponse } from '@/api/ml'
import { formatShortDate } from '@/utils/sessionStatus'
import BaseCard from '@/components/ui/BaseCard.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import {
  Cpu,
  Play,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Zap,
  UploadCloud,
  Download,
  FileSpreadsheet,
  X,
} from '@lucide/vue'

// ── Состояние ─────────────────────────────────────────────────────────────────
const modelsInfo = ref<MLModelsResponse | null>(null)
const jobs = ref<TrainingJobResponse[]>([])
const isLoading = ref(false)
const isStarting = ref(false)
const isDownloadingDataset = ref(false)
const activatingJobId = ref<number | null>(null)
const errorMessage = ref<string | null>(null)
const successMessage = ref<string | null>(null)
const datasetFile = ref<File | null>(null)
const datasetInputRef = ref<HTMLInputElement | null>(null)

// ── Параметры запуска обучения TradeSync-Trainer ─────────────────────────────
const form = reactive({
  model_name: 'tradesync-bi-encoder',
  model_version: '1.0.0',
  base_model: 'intfloat/multilingual-e5-large',
  epochs: 3,
  batch_size: 16,
  learning_rate: 0.00002,
  val_split: 0.2,
  use_feedback_log: true,
})

const statusMeta: Record<string, { label: string; cls: string }> = {
  PENDING: { label: 'В очереди', cls: 'bg-zinc-100 text-zinc-600' },
  RUNNING: { label: 'Обучение', cls: 'bg-sky-100 text-sky-700' },
  TRAINING: { label: 'Обучение', cls: 'bg-sky-100 text-sky-700' },
  COMPLETED: { label: 'Завершено', cls: 'bg-lime-100 text-lime-800' },
  FAILED: { label: 'Ошибка', cls: 'bg-rose-100 text-rose-700' },
}

function flashSuccess(text: string) {
  successMessage.value = text
  setTimeout(() => {
    if (successMessage.value === text) successMessage.value = null
  }, 4000)
}

function formatAccuracy(val?: number | null): string {
  if (val == null) return '—'
  const pct = val <= 1 ? val * 100 : val
  return `${pct.toFixed(1)}%`
}

// ── Загрузка моделей и истории запусков ───────────────────────────────────────
async function loadData() {
  isLoading.value = true
  errorMessage.value = null
  try {
    const [modelsRes, jobsRes] = await Promise.all([
      mlApi.getModels(),
      mlApi.listJobs(0, 50),
    ])
    modelsInfo.value = modelsRes
    jobs.value = jobsRes
  } catch (err: any) {
    errorMessage.value = err?.response?.data?.detail || 'Не удалось загрузить данные ML-контура'
  } finally {
    isLoading.value = false
  }
}

onMounted(loadData)

// ── Выбор файла датасета (.csv / .xlsx) ───────────────────────────────────────
function handleDatasetFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  if (!file) return
  const lower = file.name.toLowerCase()
  if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx')) {
    errorMessage.value = 'Датасет должен быть в формате .csv или .xlsx'
    input.value = ''
    return
  }
  errorMessage.value = null
  datasetFile.value = file
}

function clearDatasetFile() {
  datasetFile.value = null
  if (datasetInputRef.value) {
    datasetInputRef.value.value = ''
  }
}

async function handleDownloadDataset() {
  isDownloadingDataset.value = true
  errorMessage.value = null
  try {
    const blob = await mlApi.downloadDatasetCsv()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'tradesync_training_dataset.csv'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  } catch (err: any) {
    errorMessage.value = err?.response?.data?.detail || 'Не удалось скачать датасет'
  } finally {
    isDownloadingDataset.value = false
  }
}

// ── Запуск обучения ───────────────────────────────────────────────────────────
async function handleStartTraining() {
  isStarting.value = true
  errorMessage.value = null
  try {
    const params = {
      model_name: form.model_name.trim(),
      model_version: form.model_version.trim(),
      base_model: form.base_model.trim(),
      epochs: Number(form.epochs),
      batch_size: Number(form.batch_size),
      learning_rate: Number(form.learning_rate),
      val_split: Number(form.val_split),
      use_feedback_log: form.use_feedback_log,
    }
    const created = datasetFile.value
      ? await mlApi.startTrainingWithFile(datasetFile.value, params)
      : await mlApi.startTraining(params)
    jobs.value.unshift(created)
    const sourceLabel = datasetFile.value ? ` с файлом ${datasetFile.value.name}` : ''
    clearDatasetFile()
    flashSuccess(`Задача обучения #${created.id} (${created.model_name} v${created.model_version})${sourceLabel} поставлена в очередь`)
  } catch (err: any) {
    errorMessage.value = err?.response?.data?.detail || 'Не удалось запустить обучение модели'
  } finally {
    isStarting.value = false
  }
}

// ── Активация обученной модели ────────────────────────────────────────────────
async function handleActivateModel(job: TrainingJobResponse) {
  activatingJobId.value = job.id
  errorMessage.value = null
  try {
    const res = await mlApi.activateModel(job.id)
    flashSuccess(res.message || `Модель ${res.model_name} v${res.model_version} активирована`)
    await loadData()
  } catch (err: any) {
    errorMessage.value = err?.response?.data?.detail || 'Не удалось активировать модель'
  } finally {
    activatingJobId.value = null
  }
}
</script>

<template>
  <div class="space-y-8">
    <!-- ── Заголовок ───────────────────────────────────────────────────────── -->
    <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 class="text-3xl font-semibold tracking-tight text-zinc-900">Обучение ML</h1>
        <p class="mt-1 text-sm text-zinc-500">
          Дообучение Bi-Encoder в контуре TradeSync-Trainer на журнале исправлений и переключение активной модели.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <BaseButton
          variant="secondary"
          :icon="Download"
          :loading="isDownloadingDataset"
          @click="handleDownloadDataset"
        >
          Скачать датасет CSV
        </BaseButton>
        <BaseButton variant="secondary" :icon="RefreshCw" :loading="isLoading" @click="loadData">
          Обновить
        </BaseButton>
      </div>
    </div>

    <!-- ── Уведомления ─────────────────────────────────────────────────────── -->
    <p
      v-if="successMessage"
      role="status"
      class="flex items-center gap-2 p-3 rounded-xl bg-lime-50 text-sm text-lime-800 ring-1 ring-lime-200"
    >
      <CheckCircle2 class="w-4 h-4 shrink-0" /> {{ successMessage }}
    </p>
    <p
      v-if="errorMessage"
      role="alert"
      class="flex items-center gap-2 p-3 rounded-xl bg-rose-50 text-sm text-rose-700 ring-1 ring-rose-200"
    >
      <AlertCircle class="w-4 h-4 shrink-0" /> {{ errorMessage }}
    </p>

    <!-- ── Активная модель ─────────────────────────────────────────────────── -->
    <div class="flex flex-col gap-4 p-6 rounded-2xl bg-zinc-950 text-white sm:flex-row sm:items-center sm:justify-between">
      <div class="flex items-start gap-4 min-w-0">
        <div class="flex items-center justify-center w-11 h-11 shrink-0 rounded-xl bg-brand-400 text-zinc-950">
          <Sparkles class="w-5 h-5" :stroke-width="2" />
        </div>
        <div class="min-w-0">
          <p class="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Активная модель на сервере ИИ
          </p>
          <p class="mt-1 font-mono text-sm text-brand-300 truncate" :title="modelsInfo?.active_model_uri ?? ''">
            {{ modelsInfo?.active_model_uri || 'Не задана (используется базовая модель по умолчанию)' }}
          </p>
        </div>
      </div>

      <div v-if="modelsInfo" class="flex items-center gap-2 shrink-0">
        <span
          class="px-2.5 py-1 rounded-full text-xs font-semibold"
          :class="modelsInfo.s3_configured ? 'bg-lime-400/15 text-brand-300' : 'bg-white/10 text-zinc-300'"
        >
          {{ modelsInfo.s3_configured ? `S3: ${modelsInfo.s3_bucket || 'подключено'}` : 'Локальное хранилище' }}
        </span>
      </div>
    </div>

    <!-- ── Форма запуска TradeSync-Trainer ────────────────────────────────── -->
    <BaseCard
      title="Запуск обучения TradeSync-Trainer"
      subtitle="Сконфигурируйте гиперпараметры и запустите фоновую задачу дообучения"
    >
      <form class="space-y-4" @submit.prevent="handleStartTraining">
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Название модели</label>
            <input v-model="form.model_name" type="text" required class="field" />
          </div>

          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Версия модели</label>
            <input v-model="form.model_version" type="text" required class="field font-mono" />
          </div>

          <div class="sm:col-span-2">
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Базовая модель (base_model)</label>
            <input v-model="form.base_model" type="text" required class="field font-mono" />
          </div>

          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Эпохи (epochs)</label>
            <input v-model.number="form.epochs" type="number" min="1" max="50" required class="field font-mono" />
          </div>

          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Размер батча (batch_size)</label>
            <input v-model.number="form.batch_size" type="number" min="1" max="256" required class="field font-mono" />
          </div>

          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Learning rate</label>
            <input
              v-model.number="form.learning_rate"
              type="number"
              step="0.000001"
              min="0.000001"
              max="0.1"
              required
              class="field font-mono"
            />
          </div>

          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Доля валидации (val_split)</label>
            <input
              v-model.number="form.val_split"
              type="number"
              step="0.05"
              min="0.05"
              max="0.5"
              required
              class="field font-mono"
            />
          </div>
        </div>

        <!-- ── Опциональная загрузка файла датасета (.csv / .xlsx) ────────── -->
        <div class="p-4 rounded-xl bg-zinc-50 ring-1 ring-zinc-200/80 space-y-2.5">
          <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p class="text-xs font-semibold text-zinc-800">
                Файл датасета (.csv или .xlsx) — опционально
              </p>
              <p class="mt-0.5 text-xs text-zinc-500">
                Первые 2 колонки: <span class="font-mono">query</span> (наименование поставщика) и
                <span class="font-mono">positive_passage</span> (эталонное описание предприятия).
              </p>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <input
                ref="datasetInputRef"
                type="file"
                accept=".csv,.xlsx"
                class="hidden"
                @change="handleDatasetFileChange"
              />
              <BaseButton
                type="button"
                size="sm"
                variant="secondary"
                :icon="UploadCloud"
                @click="datasetInputRef?.click()"
              >
                {{ datasetFile ? 'Заменить файл' : 'Выбрать файл' }}
              </BaseButton>
            </div>
          </div>

          <div
            v-if="datasetFile"
            class="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white ring-1 ring-brand-300 text-xs"
          >
            <div class="flex items-center gap-2 min-w-0">
              <FileSpreadsheet class="w-4 h-4 text-brand-700 shrink-0" />
              <span class="font-medium text-zinc-900 truncate">{{ datasetFile.name }}</span>
              <span class="text-zinc-400 font-mono shrink-0">
                ({{ Math.max(1, Math.round(datasetFile.size / 1024)) }} КБ)
              </span>
            </div>
            <button
              type="button"
              title="Убрать файл"
              class="p-1 rounded-md text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 cursor-pointer"
              @click="clearDatasetFile"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div class="flex flex-col gap-4 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <label class="inline-flex items-center gap-2.5 text-sm text-zinc-700 cursor-pointer select-none">
            <input
              v-model="form.use_feedback_log"
              type="checkbox"
              class="w-4 h-4 rounded accent-brand-500 cursor-pointer"
            />
            Использовать исправления закупщиков из журнала FeedbackAuditLog
          </label>

          <BaseButton type="submit" :icon="Play" :loading="isStarting">
            Запустить обучение
          </BaseButton>
        </div>
      </form>
    </BaseCard>

    <!-- ── Таблица задач обучения ──────────────────────────────────────────── -->
    <BaseCard
      title="История задач обучения"
      :subtitle="`Всего запусков: ${jobs.length}`"
      :padded="false"
    >
      <EmptyState
        v-if="!isLoading && jobs.length === 0"
        :icon="Cpu"
        title="Запусков обучения пока нет"
        hint="Задайте параметры выше и нажмите «Запустить обучение», чтобы создать первую версию модели."
      />

      <div v-else class="overflow-x-auto">
        <table class="w-full text-sm" :class="{ 'opacity-50': isLoading }">
          <thead>
            <tr class="text-left text-xs font-medium text-zinc-500 bg-zinc-50/60">
              <th class="px-6 py-3 font-medium">Задача</th>
              <th class="px-6 py-3 font-medium">Статус</th>
              <th class="px-6 py-3 font-medium text-right">Точность автотеста</th>
              <th class="px-6 py-3 font-medium">Артефакт (S3 URI)</th>
              <th class="px-6 py-3 font-medium text-right">Создана</th>
              <th class="px-6 py-3 font-medium text-right">Действие</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-zinc-100">
            <tr v-for="job in jobs" :key="job.id" class="hover:bg-zinc-50/70 transition-colors">
              <td class="px-6 py-4">
                <div class="flex items-center gap-2">
                  <span class="font-medium text-zinc-900">{{ job.model_name }}</span>
                  <span class="px-1.5 py-0.5 rounded-md bg-zinc-100 font-mono text-xs text-zinc-600">
                    v{{ job.model_version }}
                  </span>
                </div>
                <p class="mt-0.5 text-xs font-mono text-zinc-400">
                  #{{ job.id }} · {{ job.base_model }} · {{ job.epochs }} эпох
                </p>
              </td>

              <td class="px-6 py-4">
                <div class="flex items-center gap-2">
                  <span
                    class="px-2.5 py-0.5 rounded-full text-xs font-semibold"
                    :class="statusMeta[job.status]?.cls ?? 'bg-zinc-100 text-zinc-600'"
                  >
                    {{ statusMeta[job.status]?.label ?? job.status }}
                  </span>
                  <span
                    v-if="job.is_active"
                    class="px-2 py-0.5 rounded-full text-xs font-semibold bg-brand-100 text-brand-800"
                  >
                    Активна
                  </span>
                </div>
                <p v-if="job.error_message" class="mt-1 text-xs text-rose-600 max-w-xs truncate" :title="job.error_message">
                  {{ job.error_message }}
                </p>
              </td>

              <td class="px-6 py-4 text-right font-mono tabular-nums text-zinc-800">
                {{ formatAccuracy(job.autotest_accuracy) }}
              </td>

              <td class="px-6 py-4 font-mono text-xs text-zinc-500 max-w-xs">
                <span class="block truncate" :title="job.s3_uri ?? ''">
                  {{ job.s3_uri || '—' }}
                </span>
              </td>

              <td class="px-6 py-4 text-right text-xs text-zinc-500 whitespace-nowrap">
                {{ formatShortDate(job.created_at) }}
              </td>

              <td class="px-6 py-4 text-right whitespace-nowrap">
                <BaseButton
                  v-if="job.status === 'COMPLETED'"
                  size="sm"
                  :variant="job.is_active ? 'secondary' : 'primary'"
                  :icon="Zap"
                  :loading="activatingJobId === job.id"
                  :disabled="job.is_active || !job.s3_uri"
                  @click="handleActivateModel(job)"
                >
                  {{ job.is_active ? 'Активна' : 'Активировать' }}
                </BaseButton>
                <span v-else class="text-xs text-zinc-400">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </BaseCard>
  </div>
</template>
