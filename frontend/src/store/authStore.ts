import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface User {
  id: string
  email: string
  fullName: string
}

interface AuthState {
  user: User | null
  token: string | null
  isAuthenticated: boolean
  login: (user: User, token: string) => void
  logout: () => void
  checkTokenExpiry: () => boolean   // returns true if still valid
}

/** Decode JWT payload without a library. */
function decodeJwtPayload(token: string): { exp?: number } | null {
  try {
    const base64 = token.split('.')[1]
    const json = atob(base64.replace(/-/g, '+').replace(/_/g, '/'))
    return JSON.parse(json)
  } catch {
    return null
  }
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,

      login: (user, token) =>
        set({ user, token, isAuthenticated: true }),

      logout: () =>
        set({ user: null, token: null, isAuthenticated: false }),

      checkTokenExpiry: () => {
        const { token, logout } = get()
        if (!token) return false

        const payload = decodeJwtPayload(token)
        if (!payload?.exp) return true   // no exp claim — assume valid

        const nowSeconds = Math.floor(Date.now() / 1000)
        const isExpired = payload.exp < nowSeconds

        if (isExpired) {
          logout()
          return false
        }
        return true
      },
    }),
    { name: 'jobpilot-auth' }
  )
)
