<!-- src/views/MatrixView.vue
     Шаг 3–4 процесса: сводная матрица цен поставщиков и расчёт сплита.
     Строки — эталонные шины, колонки — поставщики. Лучшая цена в строке
     подсвечивается. Ниже — SplitOptimizer (MILP) и экспорт спецификации.
-->
<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { procurementApi } from '@/api/procurement'
import type { ProcurementSessionResponse, MatchedNomenclatureRow } from '@/api/procurement'
import SplitOptimizer from '@/components/SplitOptimizer.vue'
import BaseCard from '@/components/ui/BaseCard.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import ProcessStepper from '@/components/ui/ProcessStepper.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { Search, SearchX, TrendingDown, RefreshCw, UploadCloud, Inbox, AlertCircle } from '@lucide/vue'

const route  = useRoute()
const router = useRouter()

// ── Тип строки матрицы ────────────────────────────────────────────────────────
// supplierPrices — словарь «название поставщика → цена» (null = нет предложения)
export interface ProductMatrixItem {
  id: string
  name: string
  sku: string
  category: string
  supplierPrices: Record<string, number | null>
}

// ── Состояние ─────────────────────────────────────────────────────────────────
const sessions          = ref<ProcurementSessionResponse[]>([])
const selectedSessionId = ref<number | null>(null)
const isLoading         = ref(false)
const errorMessage      = ref<string | null>(null)
const supplierNames     = ref(new Map<number, string>())  // id поставщика → название
const suppliers         = ref<string[]>([])
const products          = ref<ProductMatrixItem[]>([])

// ── Построение матрицы по позициям сессии с сервера ───────────────────────────
// Группируем предложения по эталонной шине; если у одного поставщика
// несколько цен на одну шину — оставляем минимальную.
async function loadMatrixForSession(sessionId: number | null) {
  if (!sessionId) {
    suppliers.value = []
    products.value  = []
    return
  }

  isLoading.value = true
  errorMessage.value = null
  try {
    const [detail, matchedTable] = await Promise.all([
      procurementApi.getSessionDetails(sessionId),
      procurementApi.getMatchedTable(sessionId).catch(() => [] as MatchedNomenclatureRow[]),
    ])

    const offers = detail.raw_offer_items ?? []
    if (offers.length === 0) {
      suppliers.value = []
      products.value  = []
      return
    }

    // Словарь ID эталонной шины -> название из matched-table
    const enterpriseNames = new Map<number, string>()
    for (const mr of matchedTable) {
      if (mr.enterprise_id && mr.enterprise_name) {
        enterpriseNames.set(mr.enterprise_id, mr.enterprise_name)
      }
    }

    const supSet     = new Set<string>()
    const productMap = new Map<string, ProductMatrixItem>()

    for (const offer of offers) {
      const supName =
        (offer.supplier_id && supplierNames.value.get(offer.supplier_id)) ||
        (offer.supplier_id ? `Поставщик #${offer.supplier_id}` : 'Прайс сессии')
      supSet.add(supName)

      // Название эталонной шины: из matched_tire, matched-table, первого кандидата или исходного имени
      const candSku = offer.candidates?.find((c) => (c.tire_id ?? c.id) === offer.matched_tire_id)?.sku
      const displayName =
        offer.matched_tire?.sku ||
        (offer.matched_tire_id ? enterpriseNames.get(offer.matched_tire_id) : undefined) ||
        candSku ||
        offer.raw_name

      const key = offer.matched_tire_id ? `tire-${offer.matched_tire_id}` : `raw-${offer.raw_name}`
      const row = productMap.get(key) ?? {
        id: key,
        name: displayName,
        sku: offer.supplier_article || (offer.matched_tire_id ? `TIRE-${offer.matched_tire_id}` : `ITEM-${offer.id}`),
        category: offer.matched_tire_id ? 'Сопоставлено' : 'Не сопоставлено',
        supplierPrices: {},
      }

      const prev = row.supplierPrices[supName]
      if (prev == null || offer.price < prev) row.supplierPrices[supName] = offer.price
      productMap.set(key, row)
    }

    suppliers.value = Array.from(supSet)
    products.value  = Array.from(productMap.values())
  } catch (err: any) {
    suppliers.value = []
    products.value  = []
    errorMessage.value = err?.response?.data?.detail || 'Не удалось загрузить матрицу цен с сервера'
  } finally {
    isLoading.value = false
  }
}

// ── Инициализация ─────────────────────────────────────────────────────────────
onMounted(async () => {
  isLoading.value = true
  try {
    const [sessList, supList] = await Promise.all([
      procurementApi.listSessions(0, 50),
      procurementApi.listSuppliers(),
    ])
    sessions.value = sessList
    supplierNames.value = new Map(supList.map((s) => [s.id, s.name]))

    // Сессия из ссылки (?session_id=5) или первая в списке
    const fromQuery = Number(route.query.session_id)
    selectedSessionId.value = sessList.find((s) => s.id === fromQuery)?.id ?? sessList[0]?.id ?? null
    await loadMatrixForSession(selectedSessionId.value)
  } catch (err: any) {
    errorMessage.value = err?.response?.data?.detail || 'Не удалось подключиться к серверу'
  } finally {
    isLoading.value = false
  }
})

// ── Поиск и фильтры ───────────────────────────────────────────────────────────
const searchQuery      = ref('')
const selectedCategory = ref('')

const categories = computed(() => Array.from(new Set(products.value.map((p) => p.category))))

// Отфильтрованные строки: computed пересчитывается при вводе в поиск
const filteredProducts = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return products.value.filter((item) => {
    const matchesSearch   = !q || item.name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q)
    const matchesCategory = !selectedCategory.value || item.category === selectedCategory.value
    return matchesSearch && matchesCategory
  })
})

// Минимальная цена в строке — чтобы подсветить лучшее предложение
function getLowestPrice(prices: Record<string, number | null>): number | null {
  const valid = Object.values(prices).filter((p): p is number => p != null && p > 0)
  return valid.length ? Math.min(...valid) : null
}

// Формат цены: 12000 → «12 000 ₽»
function formatCurrency(value: number | null | undefined): string {
  if (value == null) return '—'
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(value)
}
</script>

<template>
  <div class="space-y-8">
    <!-- ── Заголовок ───────────────────────────────────────────────────────── -->
    <div class="space-y-5">
      <ProcessStepper :current="3" />
      <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 class="text-3xl font-semibold tracking-tight text-zinc-900">Матрица цен и сплит</h1>
          <p class="mt-1 text-sm text-zinc-500">
            Сравните предложения поставщиков и рассчитайте самое выгодное распределение заказа.
          </p>
        </div>

        <!-- Выбор сессии -->
        <div v-if="sessions.length > 0" class="flex items-center gap-2">
          <select
            v-model="selectedSessionId"
            class="field w-72"
            @change="loadMatrixForSession(selectedSessionId)"
          >
            <option v-for="s in sessions" :key="s.id" :value="s.id">#{{ s.id }} · {{ s.title }}</option>
          </select>
          <BaseButton
            v-if="selectedSessionId"
            variant="secondary"
            :icon="RefreshCw"
            :loading="isLoading"
            title="Обновить матрицу"
            @click="loadMatrixForSession(selectedSessionId)"
          />
        </div>
      </div>
    </div>

    <p
      v-if="errorMessage"
      class="flex items-center gap-2 p-3 rounded-xl bg-rose-50 text-sm text-rose-700 ring-1 ring-rose-200"
    >
      <AlertCircle class="w-4 h-4" /> {{ errorMessage }}
    </p>

    <!-- Если в системе ещё нет ни одной закупочной сессии -->
    <BaseCard v-if="!isLoading && sessions.length === 0">
      <EmptyState
        :icon="Inbox"
        title="Закупочных сессий пока нет"
        hint="Загрузите прайс-листы поставщиков, чтобы построить сводную матрицу цен и рассчитать оптимальный сплит."
      >
        <BaseButton :icon="UploadCloud" @click="router.push('/upload')">Загрузить прайс-лист</BaseButton>
      </EmptyState>
    </BaseCard>

    <template v-else>
      <!-- ── Матрица цен ───────────────────────────────────────────────────── -->
      <BaseCard
        title="Сводная матрица"
        :subtitle="`${filteredProducts.length} позиций · ${suppliers.length} поставщиков`"
        :padded="false"
      >
        <template v-if="products.length > 0" #actions>
          <div class="relative">
            <Search class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" />
            <input v-model="searchQuery" type="text" placeholder="Поиск по названию или SKU" class="field w-64 pl-9" />
          </div>
          <select v-model="selectedCategory" class="field w-44">
            <option value="">Все статусы</option>
            <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
          </select>
        </template>

        <EmptyState
          v-if="!isLoading && filteredProducts.length === 0"
          :icon="SearchX"
          :title="products.length === 0 ? 'В выбранной сессии нет позиций' : 'Ничего не найдено'"
          :hint="products.length === 0 ? 'Выберите другую сессию или загрузите прайс-лист.' : 'Попробуйте изменить запрос или сбросить фильтр.'"
        />

        <div v-else class="overflow-x-auto">
          <table class="w-full text-sm min-w-[720px]" :class="{ 'opacity-50': isLoading }">
            <thead>
              <tr class="text-left text-xs font-medium text-zinc-500 bg-zinc-50/60">
                <!-- Первая колонка «прилипает» к левому краю при горизонтальной прокрутке -->
                <th class="sticky left-0 z-10 px-6 py-3 font-medium bg-zinc-50 min-w-72">Шина</th>
                <th class="px-6 py-3 font-medium">Статус</th>
                <th v-for="sup in suppliers" :key="sup" class="px-6 py-3 font-medium text-right min-w-40">{{ sup }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-zinc-100">
              <tr v-for="product in filteredProducts" :key="product.id" class="group hover:bg-zinc-50/70">
                <td class="sticky left-0 z-10 px-6 py-4 bg-white group-hover:bg-zinc-50">
                  <p class="font-medium text-zinc-900">{{ product.name }}</p>
                  <p class="mt-0.5 text-xs font-mono text-zinc-400">{{ product.sku }}</p>
                </td>
                <td class="px-6 py-4">
                  <span class="px-2 py-0.5 rounded-md bg-zinc-100 text-xs text-zinc-600">{{ product.category }}</span>
                </td>
                <td v-for="sup in suppliers" :key="sup" class="px-6 py-4 text-right whitespace-nowrap">
                  <!-- Лучшая цена — лаймовый бейдж со стрелкой вниз -->
                  <span
                    v-if="product.supplierPrices[sup] != null && product.supplierPrices[sup] === getLowestPrice(product.supplierPrices)"
                    class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-brand-100 font-mono font-semibold text-brand-800"
                    title="Лучшая цена"
                  >
                    <TrendingDown class="w-3.5 h-3.5" :stroke-width="2.5" />
                    {{ formatCurrency(product.supplierPrices[sup]) }}
                  </span>
                  <span v-else class="font-mono tabular-nums text-zinc-600">
                    {{ formatCurrency(product.supplierPrices[sup]) }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </BaseCard>

      <!-- ── Оптимизатор сплита и экспорт ──────────────────────────────────── -->
      <SplitOptimizer
        :session-id="selectedSessionId"
        @approved="procurementApi.listSessions(0, 50).then((list) => (sessions = list)).catch(() => {})"
      />
    </template>
  </div>
</template>
