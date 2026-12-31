import type { User } from '@supabase/supabase-js'
import { getDemoFetch } from '@/demo/demoMode'
import { DEMO_SESSION } from '@/demo/demoSession'
import { supabase } from '@/lib/supabase'

/** 登録する行の持ち主。デモ中は認証サーバーに問い合わせない */
export async function requireCurrentUser(): Promise<User> {
  if (getDemoFetch()) return DEMO_SESSION.user

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  if (error) throw error
  if (!user) throw new Error('ログインが必要です')
  return user
}
