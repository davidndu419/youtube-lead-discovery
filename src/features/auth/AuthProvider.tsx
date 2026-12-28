import { type Session, type User } from '@supabase/supabase-js'
import {
  createContext,
  type PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'

import { mapAuthError } from './auth-errors'
import { getSupabaseClient } from '@/lib/supabase'

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

interface SignUpInput {
  displayName: string
  email: string
  password: string
}

interface AuthContextValue {
  status: AuthStatus
  session: Session | null
  user: User | null
  recoverySession: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (input: SignUpInput) => Promise<{ confirmationRequired: boolean }>
  signOut: () => Promise<void>
  requestPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

async function recordAuthEvent(action: string) {
  const supabase = getSupabaseClient()
  await supabase.rpc('log_auth_event', { p_action: action })
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [recoverySession, setRecoverySession] = useState(false)

  useEffect(() => {
    const supabase = getSupabaseClient()
    let active = true
    let authEventReceived = false

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active || authEventReceived) return
        if (error) {
          setSession(null)
          setStatus('unauthenticated')
          return
        }
        setSession(data.session)
        setStatus(data.session ? 'authenticated' : 'unauthenticated')
      })
      .catch(() => {
        if (active && !authEventReceived) setStatus('unauthenticated')
      })

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return
      authEventReceived = true
      setSession(nextSession)
      setStatus(nextSession ? 'authenticated' : 'unauthenticated')
      setRecoverySession(event === 'PASSWORD_RECOVERY')

      if (event === 'SIGNED_IN' && nextSession) {
        queueMicrotask(() => void recordAuthEvent('auth.sign_in'))
      }
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      user: session?.user ?? null,
      recoverySession,
      async signIn(email, password) {
        const { error } = await getSupabaseClient().auth.signInWithPassword({
          email,
          password,
        })
        if (error) throw mapAuthError(error)
      },
      async signUp({ displayName, email, password }) {
        const redirectTo = `${window.location.origin}/sign-in?confirmed=1`
        const { data, error } = await getSupabaseClient().auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName }, emailRedirectTo: redirectTo },
        })
        if (error) throw mapAuthError(error)
        return { confirmationRequired: !data.session }
      },
      async signOut() {
        await recordAuthEvent('auth.sign_out')
        const { error } = await getSupabaseClient().auth.signOut()
        if (error) throw mapAuthError(error)
      },
      async requestPasswordReset(email) {
        const redirectTo = `${window.location.origin}/reset-password`
        const { error } = await getSupabaseClient().auth.resetPasswordForEmail(email, {
          redirectTo,
        })
        if (error) throw mapAuthError(error)
      },
      async updatePassword(password) {
        const { error } = await getSupabaseClient().auth.updateUser({ password })
        if (error) throw mapAuthError(error)
        await recordAuthEvent('auth.password_updated')
        setRecoverySession(false)
      },
    }),
    [recoverySession, session, status],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider.')
  return context
}
