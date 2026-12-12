// src/api/users.ts
import { apiClient } from './client'
import type { UserResponse } from './auth'
import type { UserRole } from '@/store/authStore'

export const usersApi = {
  /**
   * Список пользователей системы -> GET /api/v1/users
   */
  async listUsers(skip = 0, limit = 100): Promise<UserResponse[]> {
    const { data } = await apiClient.get<UserResponse[]>('/api/v1/users', {
      params: { skip, limit },
    })
    return data
  },

  /**
   * Изменение роли пользователя -> PATCH /api/v1/users/{user_id}/role
   */
  async updateUserRole(userId: number, role: UserRole): Promise<UserResponse> {
    const { data } = await apiClient.patch<UserResponse>(`/api/v1/users/${userId}/role`, {
      role,
    })
    return data
  },
}
