// src/store/authStore.ts
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { authApi } from '@/api/auth'

// ---------------------------------------------------------------------------
// Четырёхуровневая иерархия ролей:
//   full_admin — полный доступ ко всем разделам и управлению ролями
//   admin      — управление номенклатурой и обучением ML + рабочий процесс
//   manager    — рабочий процесс закупок + просмотр номенклатуры
//   user       — новый пользователь, ожидающий назначения рабочей роли
// ---------------------------------------------------------------------------
export type UserRole = 'full_admin' | 'admin' | 'manager' | 'user'

export interface AuthUser {
  id: string
  name: string
  email: string
  role: UserRole
}

/**
 * Приводит строковое значение роли (включая legacy-значения 'Buyer', 'Operator', 'meneger', 'Admin')
 * к каноническому типу UserRole.
 */
export function normalizeRole(raw?: string | null): UserRole {
  const val = (raw ?? '').trim().toLowerCase()
  if (val === 'full_admin') return 'full_admin'
  if (val === 'admin') return 'admin'
  if (val === 'manager' || val === 'meneger' || val === 'buyer' || val === 'operator') {
    return 'manager'
  }
  return 'user'
}

/**
 * Декодирует payload JWT-токена бэкенда FastAPI ({ sub: "1", role: "...", exp: ... })
 */
function decodeJwtPayload(tokenStr: string): { sub?: string; role?: string } {
  try {
    const parts = tokenStr.split('.')
    if (parts.length < 2) return {}
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join(''),
    )
    return JSON.parse(jsonPayload)
  } catch {
    return {}
  }
}

function loadStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem('ts_user')
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<AuthUser> | null
    if (!parsed || typeof parsed !== 'object' || !parsed.email) return null
    return {
      id: String(parsed.id ?? '1'),
      name: parsed.name || parsed.email.split('@')[0] || 'Пользователь',
      email: parsed.email,
      role: normalizeRole(parsed.role),
    }
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Хранилище (Store)
// ---------------------------------------------------------------------------
export const useAuthStore = defineStore('auth', () => {
  // ── Состояние (State) ──────────────────────────────────────────────────
  const user = ref<AuthUser | null>(loadStoredUser())
  const token = ref<string | null>(localStorage.getItem('ts_token'))
  const isLoading = ref(false)
  const error = ref<string | null>(null)

  // ── Геттеры (Getters) ──────────────────────────────────────────────────
  const isAuthenticated = computed(() => !!token.value && !!user.value)
  const userRole = computed<UserRole | null>(() => (user.value ? normalizeRole(user.value.role) : null))

  function hasRole(allowedRoles: UserRole[]): boolean {
    if (!userRole.value) return false
    const current = normalizeRole(userRole.value)
    if (current === 'full_admin') return true
    if (current === 'admin') {
      return (
        allowedRoles.includes('admin') ||
        allowedRoles.includes('manager') ||
        allowedRoles.includes('user')
      )
    }
    if (current === 'manager') {
      return allowedRoles.includes('manager') || allowedRoles.includes('user')
    }
    return allowedRoles.includes('user')
  }

  // ── Вспомогательные функции (Helpers) ──────────────────────────────────
  function _persist(tokenStr: string, userObj: AuthUser): void {
    user.value = userObj
    token.value = tokenStr
    localStorage.setItem('ts_user', JSON.stringify(userObj))
    localStorage.setItem('ts_token', tokenStr)
  }

  function _clearSession(): void {
    user.value = null
    token.value = null
    localStorage.removeItem('ts_user')
    localStorage.removeItem('ts_token')
    sessionStorage.removeItem('ts_user')
    sessionStorage.removeItem('ts_token')
  }

  // ── Действия (Actions) ─────────────────────────────────────────────────

  /**
   * Синхронизирует профиль и актуальную роль пользователя через GET /auth/me.
   * Ошибки 401 обрабатываются перехватчиком Axios; прочие сетевые ошибки игнорируются.
   */
  async function fetchMe(): Promise<AuthUser | null> {
    if (!token.value) return null
    try {
      const me = await authApi.me()
      const displayName = user.value?.name || me.email.split('@')[0] || 'Пользователь'
      const updatedUser: AuthUser = {
        id: String(me.id),
        name: displayName,
        email: me.email,
        role: normalizeRole(me.role),
      }
      user.value = updatedUser
      localStorage.setItem('ts_user', JSON.stringify(updatedUser))
      return updatedUser
    } catch {
      return null
    }
  }

  /**
   * Авторизация через бэкенд POST /auth/login.
   * Извлекает id пользователя и роль напрямую из JWT-токена бэкенда и обновляет профиль через /auth/me.
   */
  async function login(email: string, password: string): Promise<AuthUser> {
    isLoading.value = true
    error.value = null

    try {
      const response = await authApi.login({ email, password })
      const tokenStr = response.access_token
      if (!tokenStr) {
        throw new Error('Токен не был получен от сервера')
      }

      const payload = decodeJwtPayload(tokenStr)
      const role: UserRole = normalizeRole(payload.role)
      const displayName = email.split('@')[0] || 'Пользователь'

      const authUser: AuthUser = {
        id: payload.sub || '1',
        name: displayName,
        email,
        role,
      }

      _persist(tokenStr, authUser)
      await fetchMe()
      return user.value ?? authUser
    } catch (err: any) {
      const message =
        err?.response?.data?.detail || err?.message || 'Ошибка соединения с сервером.'
      error.value = typeof message === 'string' ? message : JSON.stringify(message)
      throw err
    } finally {
      isLoading.value = false
    }
  }

  /**
   * Регистрация нового пользователя через POST /auth/register с последующим автоматическим входом.
   */
  async function register(email: string, password: string): Promise<AuthUser> {
    isLoading.value = true
    error.value = null

    try {
      await authApi.register({ email, password })
      return await login(email, password)
    } catch (err: any) {
      const message =
        err?.response?.data?.detail || err?.message || 'Ошибка при регистрации пользователя.'
      error.value = typeof message === 'string' ? message : JSON.stringify(message)
      throw err
    } finally {
      isLoading.value = false
    }
  }

  function logout(): void {
    _clearSession()
    error.value = null
  }

  function forceLogout(): void {
    _clearSession()
    error.value = 'Срок действия вашей сессии истек. Пожалуйста, войдите снова.'
  }

  return {
    user,
    token,
    isLoading,
    error,
    isAuthenticated,
    userRole,
    hasRole,
    fetchMe,
    login,
    register,
    logout,
    forceLogout,
  }
})
