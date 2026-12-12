<!-- src/views/CatalogView.vue
     Эталонная номенклатура шин предприятия.
     Администраторы (admin / full_admin) могут создавать, редактировать и удалять позиции;
     менеджеры работают в режиме «Только просмотр».
-->
<script setup lang="ts">
import { ref, computed, reactive, onMounted } from 'vue'
import {
  catalogApi,
  type TireCatalogItem,
  type TireCatalogCreatePayload,
  type CatalogReferences,
} from '@/api/catalog'
import { useAuthStore } from '@/store/authStore'
import BaseCard from '@/components/ui/BaseCard.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  PackageOpen,
  Eye,
  X,
} from '@lucide/vue'

const auth = useAuthStore()
const canEdit = computed(() => auth.hasRole(['admin']))

// ── Состояние каталога ────────────────────────────────────────────────────────
const tires = ref<TireCatalogItem[]>([])
const references = ref<CatalogReferences>({
  patterns: [],
  seasonalities: [],
  load_indices: [],
  speed_indices: [],
})
const searchQuery = ref('')
const isLoading = ref(false)
const isSaving = ref(false)
const deletingId = ref<number | null>(null)
const confirmDeleteId = ref<number | null>(null)
const errorMessage = ref<string | null>(null)
const successMessage = ref<string | null>(null)

// ── Форма создания / редактирования ───────────────────────────────────────────
const showForm = ref(false)
const editingTireId = ref<number | null>(null)
const form = reactive({
  sku: '',
  width_mm: 205,
  profile_ratio: 55,
  diameter_inch: 16,
  load_index_code: null as number | null,
  speed_index_code: '' as string,
  pattern_id: null as number | null,
  seasonality_id: null as number | null,
  search_text: '' as string,
})

function resetForm() {
  editingTireId.value = null
  form.sku = ''
  form.width_mm = 205
  form.profile_ratio = 55
  form.diameter_inch = 16
  form.load_index_code = null
  form.speed_index_code = ''
  form.pattern_id = null
  form.seasonality_id = null
  form.search_text = ''
}

function openCreateForm() {
  resetForm()
  showForm.value = true
}

function openEditForm(tire: TireCatalogItem) {
  editingTireId.value = tire.id
  form.sku = tire.sku
  form.width_mm = tire.width_mm
  form.profile_ratio = tire.profile_ratio
  form.diameter_inch = tire.diameter_inch
  form.load_index_code = tire.load_index_code ?? null
  form.speed_index_code = tire.speed_index_code ?? ''
  form.pattern_id = tire.pattern_id ?? null
  form.seasonality_id = tire.seasonality_id ?? null
  form.search_text = tire.search_text ?? ''
  showForm.value = true
}

function closeForm() {
  showForm.value = false
  resetForm()
}

function flashSuccess(text: string) {
  successMessage.value = text
  setTimeout(() => {
    if (successMessage.value === text) successMessage.value = null
  }, 3500)
}

// ── Загрузка данных ───────────────────────────────────────────────────────────
async function loadTires() {
  isLoading.value = true
  errorMessage.value = null
  try {
    tires.value = await catalogApi.listTires({
      search: searchQuery.value,
      skip: 0,
      limit: 200,
    })
  } catch (err: any) {
    errorMessage.value = err?.response?.data?.detail || 'Не удалось загрузить каталог номенклатуры'
  } finally {
    isLoading.value = false
  }
}

async function loadReferences() {
  try {
    references.value = await catalogApi.getReferences()
  } catch {
    // Справочники опциональны — при ошибке форма остаётся работоспособной
  }
}

onMounted(async () => {
  await Promise.all([loadTires(), loadReferences()])
})

// ── Сохранение шины ───────────────────────────────────────────────────────────
const isFormValid = computed(
  () =>
    form.sku.trim().length > 0 &&
    Number(form.width_mm) > 0 &&
    Number(form.profile_ratio) > 0 &&
    Number(form.diameter_inch) > 0,
)

async function handleSaveTire() {
  if (!canEdit.value || !isFormValid.value) return
  isSaving.value = true
  errorMessage.value = null

  const payload: TireCatalogCreatePayload = {
    sku: form.sku.trim(),
    width_mm: Number(form.width_mm),
    profile_ratio: Number(form.profile_ratio),
    diameter_inch: Number(form.diameter_inch),
    load_index_code: form.load_index_code ? Number(form.load_index_code) : null,
    speed_index_code: form.speed_index_code.trim() || null,
    pattern_id: form.pattern_id ? Number(form.pattern_id) : null,
    seasonality_id: form.seasonality_id ? Number(form.seasonality_id) : null,
    search_text: form.search_text.trim() || null,
  }

  try {
    if (editingTireId.value !== null) {
      const updated = await catalogApi.updateTire(editingTireId.value, payload)
      const idx = tires.value.findIndex((t) => t.id === editingTireId.value)
      if (idx !== -1) tires.value[idx] = updated
      flashSuccess(`Позиция ${updated.sku} обновлена`)
    } else {
      const created = await catalogApi.createTire(payload)
      tires.value.unshift(created)
      flashSuccess(`Позиция ${created.sku} добавлена в номенклатуру`)
    }
    closeForm()
  } catch (err: any) {
    errorMessage.value = err?.response?.data?.detail || 'Не удалось сохранить позицию каталога'
  } finally {
    isSaving.value = false
  }
}

// ── Удаление шины ─────────────────────────────────────────────────────────────
async function handleDeleteTire(tire: TireCatalogItem) {
  if (!canEdit.value) return
  deletingId.value = tire.id
  errorMessage.value = null
  try {
    await catalogApi.deleteTire(tire.id)
    tires.value = tires.value.filter((t) => t.id !== tire.id)
    confirmDeleteId.value = null
    flashSuccess(`Позиция ${tire.sku} удалена`)
  } catch (err: any) {
    errorMessage.value = err?.response?.data?.detail || 'Не удалось удалить позицию'
  } finally {
    deletingId.value = null
  }
}

function formatDimensions(t: TireCatalogItem): string {
  return `${t.width_mm}/${t.profile_ratio} R${t.diameter_inch}`
}

function formatIndices(t: TireCatalogItem): string {
  const load = t.load_index_code ?? '—'
  const speed = t.speed_index_code ?? '—'
  return t.load_index_code || t.speed_index_code ? `${load}${speed}` : '—'
}
</script>

<template>
  <div class="space-y-8">
    <!-- ── Заголовок ───────────────────────────────────────────────────────── -->
    <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <div class="flex items-center gap-3">
          <h1 class="text-3xl font-semibold tracking-tight text-zinc-900">Номенклатура предприятия</h1>
          <span
            v-if="!canEdit"
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-600"
          >
            <Eye class="w-3.5 h-3.5" />
            Только просмотр
          </span>
        </div>
        <p class="mt-1 text-sm text-zinc-500">
          Эталонный каталог шин, используемый ML-моделью при сопоставлении прайс-листов.
        </p>
      </div>

      <div class="flex items-center gap-2">
        <BaseButton variant="secondary" :icon="RefreshCw" :loading="isLoading" @click="loadTires">
          Обновить
        </BaseButton>
        <BaseButton v-if="canEdit" :icon="Plus" @click="openCreateForm">
          Добавить шину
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

    <!-- ── Форма создания / редактирования (только admin / full_admin) ─────── -->
    <BaseCard
      v-if="canEdit && showForm"
      :title="editingTireId !== null ? `Редактирование шины #${editingTireId}` : 'Новая эталонная шина'"
      subtitle="Заполните SKU, геометрию и (при необходимости) справочные индексы"
    >
      <template #actions>
        <button
          type="button"
          title="Закрыть форму"
          class="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 cursor-pointer"
          @click="closeForm"
        >
          <X class="w-4 h-4" />
        </button>
      </template>

      <form class="space-y-4" @submit.prevent="handleSaveTire">
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div class="sm:col-span-2">
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">SKU / Артикул *</label>
            <input
              v-model="form.sku"
              type="text"
              required
              placeholder="Напр. MICHELIN-PS5-225-45-17"
              class="field font-mono"
            />
          </div>

          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Ширина (мм) *</label>
            <input v-model.number="form.width_mm" type="number" min="100" max="450" required class="field font-mono" />
          </div>

          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Профиль (%) *</label>
            <input v-model.number="form.profile_ratio" type="number" min="20" max="100" required class="field font-mono" />
          </div>

          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Диаметр (R) *</label>
            <input v-model.number="form.diameter_inch" type="number" min="10" max="30" required class="field font-mono" />
          </div>

          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Индекс нагрузки</label>
            <select v-if="references.load_indices.length > 0" v-model="form.load_index_code" class="field">
              <option :value="null">— Не указан —</option>
              <option v-for="li in references.load_indices" :key="li.code" :value="li.code">
                {{ li.code }}{{ li.max_load_kg ? ` (${li.max_load_kg} кг)` : '' }}
              </option>
            </select>
            <input
              v-else
              v-model.number="form.load_index_code"
              type="number"
              placeholder="Напр. 91"
              class="field font-mono"
            />
          </div>

          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Индекс скорости</label>
            <select v-if="references.speed_indices.length > 0" v-model="form.speed_index_code" class="field">
              <option value="">— Не указан —</option>
              <option v-for="si in references.speed_indices" :key="si.code" :value="si.code">
                {{ si.code }}{{ si.max_speed_kmh ? ` (${si.max_speed_kmh} км/ч)` : '' }}
              </option>
            </select>
            <input
              v-else
              v-model="form.speed_index_code"
              type="text"
              maxlength="2"
              placeholder="Напр. V"
              class="field font-mono uppercase"
            />
          </div>

          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Модель (Pattern)</label>
            <select v-if="references.patterns.length > 0" v-model="form.pattern_id" class="field">
              <option :value="null">— Не указана —</option>
              <option v-for="p in references.patterns" :key="p.id" :value="p.id">
                {{ p.manufacturer_name ? `${p.manufacturer_name} · ` : '' }}{{ p.name }}
              </option>
            </select>
            <input
              v-else
              v-model.number="form.pattern_id"
              type="number"
              placeholder="ID модели"
              class="field font-mono"
            />
          </div>

          <div>
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Сезонность</label>
            <select v-if="references.seasonalities.length > 0" v-model="form.seasonality_id" class="field">
              <option :value="null">— Не указана —</option>
              <option v-for="s in references.seasonalities" :key="s.id" :value="s.id">
                {{ s.name }}
              </option>
            </select>
            <input
              v-else
              v-model.number="form.seasonality_id"
              type="number"
              placeholder="ID сезонности"
              class="field font-mono"
            />
          </div>

          <div class="sm:col-span-2 lg:col-span-3">
            <label class="block mb-1.5 text-xs font-medium text-zinc-700">Поисковое описание</label>
            <input
              v-model="form.search_text"
              type="text"
              placeholder="Развёрнутое текстовое описание для ML-поиска (опционально)"
              class="field"
            />
          </div>
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <BaseButton variant="secondary" @click="closeForm">Отмена</BaseButton>
          <BaseButton type="submit" :loading="isSaving" :disabled="!isFormValid">
            {{ editingTireId !== null ? 'Сохранить изменения' : 'Создать позицию' }}
          </BaseButton>
        </div>
      </form>
    </BaseCard>

    <!-- ── Таблица каталога ────────────────────────────────────────────────── -->
    <BaseCard
      title="Каталог эталонных шин"
      :subtitle="`Показано позиций: ${tires.length}`"
      :padded="false"
    >
      <template #actions>
        <form class="flex items-center gap-2" @submit.prevent="loadTires">
          <div class="relative">
            <Search class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" />
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Поиск по SKU или описанию..."
              class="field w-64 pl-9 h-9"
            />
          </div>
          <BaseButton type="submit" size="sm" variant="secondary" :loading="isLoading">
            Найти
          </BaseButton>
        </form>
      </template>

      <EmptyState
        v-if="!isLoading && tires.length === 0"
        :icon="PackageOpen"
        title="Позиции не найдены"
        :hint="searchQuery ? 'Попробуйте изменить поисковый запрос.' : 'Каталог номенклатуры пока пуст.'"
      >
        <BaseButton v-if="canEdit" size="sm" :icon="Plus" @click="openCreateForm">
          Добавить первую шину
        </BaseButton>
      </EmptyState>

      <div v-else class="overflow-x-auto">
        <table class="w-full text-sm" :class="{ 'opacity-50': isLoading }">
          <thead>
            <tr class="text-left text-xs font-medium text-zinc-500 bg-zinc-50/60">
              <th class="px-6 py-3 font-medium w-20">ID</th>
              <th class="px-6 py-3 font-medium">SKU</th>
              <th class="px-6 py-3 font-medium">Размерность</th>
              <th class="px-6 py-3 font-medium">Индексы</th>
              <th class="px-6 py-3 font-medium">Поисковое описание</th>
              <th v-if="canEdit" class="px-6 py-3 font-medium text-right w-44">Действия</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-zinc-100">
            <tr v-for="tire in tires" :key="tire.id" class="hover:bg-zinc-50/70 transition-colors">
              <td class="px-6 py-4 font-mono text-xs text-zinc-500">#{{ tire.id }}</td>
              <td class="px-6 py-4 font-mono font-medium text-zinc-900">{{ tire.sku }}</td>
              <td class="px-6 py-4 font-mono text-zinc-700 whitespace-nowrap">
                {{ formatDimensions(tire) }}
              </td>
              <td class="px-6 py-4 font-mono text-zinc-600 whitespace-nowrap">
                {{ formatIndices(tire) }}
              </td>
              <td class="px-6 py-4 text-zinc-600 max-w-md">
                <p class="truncate" :title="tire.search_text ?? ''">
                  {{ tire.search_text || '—' }}
                </p>
              </td>
              <td v-if="canEdit" class="px-6 py-4 text-right whitespace-nowrap">
                <div v-if="confirmDeleteId === tire.id" class="inline-flex items-center gap-1.5">
                  <BaseButton
                    size="sm"
                    variant="danger"
                    :loading="deletingId === tire.id"
                    @click="handleDeleteTire(tire)"
                  >
                    Удалить
                  </BaseButton>
                  <BaseButton size="sm" variant="ghost" @click="confirmDeleteId = null">
                    Отмена
                  </BaseButton>
                </div>
                <div v-else class="inline-flex items-center gap-1">
                  <BaseButton
                    size="sm"
                    variant="ghost"
                    :icon="Pencil"
                    title="Редактировать"
                    @click="openEditForm(tire)"
                  >
                    Изм.
                  </BaseButton>
                  <BaseButton
                    size="sm"
                    variant="ghost"
                    :icon="Trash2"
                    title="Удалить"
                    @click="confirmDeleteId = tire.id"
                  />
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </BaseCard>
  </div>
</template>
