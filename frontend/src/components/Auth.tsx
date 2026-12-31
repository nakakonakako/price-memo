import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { useAuth } from '@/contexts/AuthContext'
import { DataHandlingDisclosure } from '@/features/data-management/components/DataHandlingDisclosure'
import { supabase } from '@/lib/supabase'

export function Auth() {
  const [isLoading, setIsLoading] = useState(false)
  const { startDemo } = useAuth()

  const handleStartDemo = async () => {
    setIsLoading(true)
    try {
      await startDemo()
    } catch (error) {
      console.error('Failed to start the demo:', error)
      toast.error('デモを開けませんでした。もう一度お試しください。')
      setIsLoading(false)
    }
  }

  const handleGoogleLogin = async () => {
    setIsLoading(true)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/`,
        },
      })
      if (error) throw error
    } catch (error) {
      console.error('Login error:', error)
      toast.error('ログインに失敗しました。もう一度お試しください。')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4">
      <div className="rm-card w-full max-w-sm p-8 text-center">
        <h1 className="text-2xl font-bold text-[var(--rm-text-primary)]">
          単価メモ
        </h1>
        <p className="mt-4 text-sm leading-6 text-[var(--rm-text-secondary)] [word-break:auto-phrase]">
          値段と内容量を記録して、店頭で前の値段と比べられます。
        </p>
        <Button
          onClick={() => void handleGoogleLogin()}
          disabled={isLoading}
          className="mt-6 w-full"
        >
          {isLoading ? '処理中...' : 'Googleでログイン'}
        </Button>
        <Button
          variant="secondary"
          onClick={() => void handleStartDemo()}
          disabled={isLoading}
          className="mt-3 w-full"
        >
          ログインせずに試す
        </Button>
        <DataHandlingDisclosure className="mt-4 inline-flex min-h-11 items-center text-sm text-[var(--rm-primary)] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--rm-focus)]" />
      </div>
    </div>
  )
}
