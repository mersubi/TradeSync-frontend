<!-- src/views/UsersView.vue
     Управление пользователями и ролями (доступно только full_admin).
-->
<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { usersApi } from '@/api/users'
import type { UserResponse } from '@/api/auth'
import { useAuthStore, normalizeRole, type UserRole } from '@/store/authStore'
import BaseCard from '@/components/ui/BaseCard.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { Users, RefreshCw, CheckCircle2, AlertCircle, Shield } from '@lucide/vue'

const auth = useAuthStore()

// ── Состояние ─────────────────────────────────────────────────────────────────
const users = ref<UserResponse[]>([])
const draftRoles = ref<Record<number, UserRole>>({})
const isLoading = ref(false)
const savingUserId = ref<number | null>(null)
const errorMessage = ref<string | null>(null)
const successMessage = ref<string | null>(null)

const roleOptions: Array<{ value: UserRole; label: string }> = [
  { value: 'user', label: 'Пользователь (ожидает роли)' },
  { value: 'manager', label: 'Менеджер' },
  { value: 'admin', label: 'Администратор' },
  { value: 'full_admin', label: 'Главный администратор' },
]

const roleBadgeMeta: Record<UserRole, { label: string; cls: string }> = {
  full_admin: { label: 'Главный администратор', cls: 'bg-zinc-900 text-brand-400' },
  admin: { label: 'Администратор', cls: 'bg-brand-100 text-brand-800' },
  manager: { label: 'Менеджер', cls: 'bg-zinc-100 text-zinc-700' },
  user: { label: 'Ожидает роли', cls: 'bg-amber-100 text-amber-800' },
}

function isSelf(u: UserResponse): boolean {
  return Number(auth.user?.id) === u.id
}

function currentNormalizedRole(u: UserResponse): UserRole {
  return normalizeRole(u.role)
}

function flashSuccess(text: string) {
  successMessage.value = text
  setTimeout(() => {
    if (successMessage.value === text) successMessage.value = null
  }, 3500)
}

// ── Загрузка списка пользователей ─────────────────────────────────────────────
async function loadUsers() {
  isLoading.value = true
  errorMessage.value = null
  try {
    const list = await usersApi.listUsers(0, 100)
    users.value = list
    const drafts: Record<number, UserRole> = {}
    for (const u of list) {
      drafts[u.id] = normalizeRole(u.role)
    }
    draftRoles.value = drafts
  } catch (err: any) {
    errorMessage.value = err?.response?.data?.detail || 'Не удалось загрузить список пользователей'
  } finally {
    isLoading.value = false
  }
}

onMounted(loadUsers)

// ── Сохранение новой роли ─────────────────────────────────────────────────────
async function handleRoleChange(u: UserResponse) {
  if (isSelf(u)) return
  const nextRole = draftRoles.value[u.id]
  if (!nextRole || nextRole === currentNormalizedRole(u)) return

  savingUserId.value = u.id
  errorMessage.value = null
  try {
    const updated = await usersApi.updateUserRole(u.id, nextRole)
    const idx = users.value.findIndex((item) => item.id === u.id)
    if (idx !== -1) {
      users.value[idx] = updated
    }
    draftRoles.value[u.id] = normalizeRole(updated.role)
    flashSuccess(`Роль пользователя ${updated.email} обновлена: ${roleBadgeMeta[normalizeRole(updated.role)].label}`)
  } catch (err: any) {
    draftRoles.value[u.id] = currentNormalizedRole(u)
    errorMessage.value = err?.response?.data?.detail || 'Не удалось изменить роль пользователя'
  } finally {
    savingUserId.value = null
  }
}
</script>

<template>
  <div class="space-y-8">
    <!-- ── Заголовок ───────────────────────────────────────────────────────── -->
    <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 class="text-3xl font-semibold tracking-tight text-zinc-900">Пользователи и роли</h1>
        <p class="mt-1 text-sm text-zinc-500">
          Настройка прав доступа в системе TradeSync. Изменение собственной роли заблокировано.
        </p>
      </div>
      <BaseButton variant="secondary" :icon="RefreshCw" :loading="isLoading" @click="loadUsers">
        Обновить
      </BaseButton>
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

    <!-- ── Таблица пользователей ───────────────────────────────────────────── -->
    <BaseCard
      title="Учётные записи"
      :subtitle="`Всего пользователей: ${users.length}`"
      :padded="false"
    >
      <EmptyState
        v-if="!isLoading && users.length === 0"
        :icon="Users"
        title="Пользователи не найдены"
        hint="Список учётных записей пуст или недоступен."
      />

      <div v-else class="overflow-x-auto">
        <table class="w-full text-sm" :class="{ 'opacity-50': isLoading }">
          <thead>
            <tr class="text-left text-xs font-medium text-zinc-500 bg-zinc-50/60">
              <th class="px-6 py-3 font-medium w-20">ID</th>
              <th class="px-6 py-3 font-medium">Email</th>
              <th class="px-6 py-3 font-medium">Текущая роль</th>
              <th class="px-6 py-3 font-medium w-80">Назначить роль</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-zinc-100">
            <tr v-for="u in users" :key="u.id" class="hover:bg-zinc-50/70 transition-colors">
              <td class="px-6 py-4 font-mono text-xs text-zinc-500">#{{ u.id }}</td>
              <td class="px-6 py-4">
                <div class="flex items-center gap-2">
                  <span class="font-medium text-zinc-900">{{ u.email }}</span>
                  <span
                    v-if="isSelf(u)"
                    class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-brand-100 text-brand-800"
                  >
                    Вы
                  </span>
                </div>
              </td>
              <td class="px-6 py-4">
                <span
                  class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                  :class="roleBadgeMeta[currentNormalizedRole(u)].cls"
                >
                  <Shield class="w-3 h-3" />
                  {{ roleBadgeMeta[currentNormalizedRole(u)].label }}
                </span>
              </td>
              <td class="px-6 py-4">
                <div class="flex items-center gap-2">
                  <select
                    v-model="draftRoles[u.id]"
                    class="field h-9"
                    :disabled="isSelf(u) || savingUserId === u.id"
                    :title="isSelf(u) ? 'Нельзя изменить собственную роль' : 'Выберите роль пользователя'"
                  >
                    <option v-for="opt in roleOptions" :key="opt.value" :value="opt.value">
                      {{ opt.label }}
                    </option>
                  </select>
                  <BaseButton
                    size="sm"
                    variant="secondary"
                    :loading="savingUserId === u.id"
                    :disabled="isSelf(u) || draftRoles[u.id] === currentNormalizedRole(u)"
                    :title="isSelf(u) ? 'Нельзя изменить собственную роль' : 'Применить выбранную роль'"
                    @click="handleRoleChange(u)"
                  >
                    Применить
                  </BaseButton>
                </div>
                <p v-if="isSelf(u)" class="mt-1 text-xs text-zinc-400">
                  Нельзя изменить собственную роль
                </p>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </BaseCard>
  </div>
</template>
