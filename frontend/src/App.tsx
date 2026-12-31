import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { Auth } from '@/components/Auth'
import { MainLayout, type TabId } from '@/components/MainLayout'
import { PrivacyPolicyPage } from '@/components/PrivacyPolicyPage'
import { LoadingMessage } from '@/components/ui/LoadingMessage'
import { useAuth } from '@/contexts/AuthContext'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import type { FolderDetailRequest } from '@/features/folders/folderDetailRequest'
import { ShoppingMemoPage } from '@/features/memo/components/ShoppingMemoPage'
import { DataDeletionDialog } from '@/features/data-management/components/DataDeletionDialog'
import { installResumeSyncListeners } from '@/lib/resumeSync'
import {
  clearPendingExternalSync,
  requestExternalSync,
  subscribeExternalSync,
} from '@/lib/externalSync'
import { subscribePriceMemoRealtime } from '@/lib/priceMemoRealtime'
import { refreshStoresCacheFromRealtime } from '@/features/stores/api/storesCache'

const FoldersPage = lazy(() =>
  import('@/features/folders/components/FoldersPage').then((m) => ({
    default: m.FoldersPage,
  })),
)
const TrendsPage = lazy(() =>
  import('@/features/trends/components/TrendsPage').then((m) => ({
    default: m.TrendsPage,
  })),
)

function TabPanel({
  active,
  children,
}: {
  active: boolean
  children: ReactNode
}) {
  return (
    <div
      className={active ? undefined : 'hidden'}
      aria-hidden={!active}
    >
      {children}
    </div>
  )
}

function TabFallback() {
  return <LoadingMessage />
}

function AuthenticatedApp({
  session,
  isDemo,
  logout,
}: {
  session: Session
  isDemo: boolean
  logout: () => Promise<void>
}) {
  const [tab, setTab] = useState<TabId>('memo')
  const [dataGeneration, setDataGeneration] = useState(0)
  const [isDeletionOpen, setIsDeletionOpen] = useState(false)
  const closeDeletion = useCallback(() => setIsDeletionOpen(false), [])
  const [visited, setVisited] = useState<Record<TabId, boolean>>({
    memo: true,
    folders: false,
    trends: false,
  })
  const isLargeScreen = useMediaQuery('(min-width: 1024px)')
  const [folderDetailRequest, setFolderDetailRequest] =
    useState<FolderDetailRequest | null>(null)
  const folderDetailRequestSeq = useRef(0)

  const activeTab = isLargeScreen && tab === 'trends' ? 'folders' : tab
  const changeTab = (nextTab: TabId) => {
    const next = isLargeScreen && nextTab === 'trends' ? 'folders' : nextTab
    setTab(next)
    setVisited((prev) => (prev[next] ? prev : { ...prev, [next]: true }))
  }
  const memoScrollRef = useRef(0)
  const requestFolderDetail = (folderId: string) => {
    memoScrollRef.current = window.scrollY
    folderDetailRequestSeq.current += 1
    setFolderDetailRequest({
      id: folderDetailRequestSeq.current,
      folderId,
    })
    changeTab('folders')
  }
  const returnToMemo = () => {
    changeTab('memo')
    requestAnimationFrame(() => window.scrollTo(0, memoScrollRef.current))
  }
  const handleFolderDetailRequestHandled = useCallback((requestId: number) => {
    setFolderDetailRequest((current) =>
      current?.id === requestId ? null : current,
    )
  }, [])
  const handleMyDataDeleted = useCallback(() => {
    setDataGeneration((generation) => generation + 1)
    setTab('memo')
    setFolderDetailRequest(null)
    setVisited((prev) => ({ ...prev, memo: true }))
    setIsDeletionOpen(false)
    toast.success('データを削除しました')
  }, [])

  const handleAccountDeleted = useCallback(() => {
    toast.success('アカウントを削除しました')
    // この端末に残ったログイン情報を消し、ログイン画面に戻る
    void logout()
  }, [logout])

  useEffect(() => installResumeSyncListeners(), [])

  useEffect(
    () =>
      subscribeExternalSync((tables) => {
        if (!tables.has('price_stores')) return
        void refreshStoresCacheFromRealtime().catch(() => {
          // A failed catalog refresh keeps the current cache and is retried on the next event/resume.
        })
      }),
    [],
  )

  useEffect(
    () => {
      if (isDemo) return
      const unsubscribe = subscribePriceMemoRealtime(session.user.id, (table) => {
        requestExternalSync([table])
      })
      return () => {
        unsubscribe()
        clearPendingExternalSync()
      }
    },
    [isDemo, session.user.id],
  )

  return (
    <MainLayout
      activeTab={activeTab}
      onTabChange={changeTab}
      userLabel={session.user.email ?? 'ユーザー'}
      isDemo={isDemo}
      onLogout={() => void logout()}
      onOpenDeletion={() => setIsDeletionOpen(true)}
      hiddenTabs={isLargeScreen ? ['trends'] : []}
    >
      <TabPanel active={activeTab === 'memo'} key={`memo-${dataGeneration}`}>
        <ShoppingMemoPage
          active={activeTab === 'memo'}
          onOpenFolder={requestFolderDetail}
        />
      </TabPanel>
      {(visited.folders || activeTab === 'folders') && (
        <TabPanel active={activeTab === 'folders'} key={`folders-${dataGeneration}`}>
          <Suspense fallback={<TabFallback />}>
            <FoldersPage
              active={activeTab === 'folders'}
              folderDetailRequest={folderDetailRequest}
              onFolderDetailRequestHandled={handleFolderDetailRequestHandled}
              onBackToMemo={returnToMemo}
            />
          </Suspense>
        </TabPanel>
      )}
      {(visited.trends || activeTab === 'trends') && (
        <TabPanel active={activeTab === 'trends'} key={`trends-${dataGeneration}`}>
          <Suspense fallback={<TabFallback />}>
            <TrendsPage active={activeTab === 'trends'} />
          </Suspense>
        </TabPanel>
      )}
      <DataDeletionDialog
        open={isDeletionOpen}
        onClose={closeDeletion}
        onDataDeleted={handleMyDataDeleted}
        onAccountDeleted={handleAccountDeleted}
      />
    </MainLayout>
  )
}

export default function App() {
  const { session, isLoading, isDemo, logout } = useAuth()

  // ログイン前でも、初めての人が読めるようにする
  if (window.location.pathname.replace(/\/+$/, '') === '/privacy') {
    return <PrivacyPolicyPage />
  }

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <LoadingMessage />
      </div>
    )
  }

  if (!session) {
    return <Auth />
  }

  return (
    <AuthenticatedApp
      key={session.user.id}
      session={session}
      isDemo={isDemo}
      logout={logout}
    />
  )
}
