/* eslint-disable react-refresh/only-export-components */

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { getDemoFetch, setDemoFetch } from '@/demo/demoMode'
import { DEMO_SESSION } from '@/demo/demoSession'
import { applyAuthIdentity } from '@/lib/authIdentity'
import { supabase } from '@/lib/supabase'

type AuthContextType = {
  session: Session | null
  isLoading: boolean
  isDemo: boolean
  startDemo: () => Promise<void>
  /** デモ中はデモを終えて、始める前の状態に戻る */
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  isLoading: true,
  isDemo: false,
  startDemo: async () => {},
  logout: async () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isDemo, setIsDemo] = useState(false)

  useEffect(() => {
    let authListenerHandled = false

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      authListenerHandled = true
      // 別のタブでログインしても、デモの画面と記録はそのまま残す
      if (!getDemoFetch()) applyAuthIdentity(session)
      setSession(session)
      setIsLoading(false)
    })

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!authListenerHandled) {
        applyAuthIdentity(session)
        setSession(session)
        setIsLoading(false)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  const startDemo = async () => {
    const { createDemoFetch } = await import('@/demo/demoBackend')
    setDemoFetch(createDemoFetch())
    applyAuthIdentity(DEMO_SESSION)
    setIsDemo(true)
  }

  const logout = async () => {
    if (isDemo) {
      setDemoFetch(null)
      applyAuthIdentity(session)
      setIsDemo(false)
      return
    }
    await supabase.auth.signOut({ scope: 'local' })
  }

  return (
    <AuthContext.Provider value={{ session: isDemo ? DEMO_SESSION : session, isLoading, isDemo, startDemo, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
