import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ChartLine,
  CircleUser,
  Folder,
  ListChecks,
  LogOut,
  ShieldCheck,
  Tags,
  Trash2,
  type LucideIcon,
} from 'lucide-react'

export type TabId = 'memo' | 'folders' | 'trends'

interface TabDefinition {
  id: TabId
  label: string
  /** PCのサイドバーで、選択中の項目とマウスを置いた項目の名前の右に出す短い説明 */
  description: string
  Icon: LucideIcon
}

const TABS: TabDefinition[] = [
  {
    id: 'memo',
    label: '買い物メモ',
    description: '店で比べる',
    Icon: ListChecks,
  },
  { id: 'folders', label: 'フォルダ', description: '記録と推移', Icon: Folder },
  { id: 'trends', label: '値段推移', description: 'グラフ', Icon: ChartLine },
]

const DEMO_NOTICE = 'デモ：入力した内容は保存されません'

type AccountActions = {
  isDemo: boolean
  userLabel: string
  onLogout: () => void
  onOpenDataHandling: () => void
  onOpenDeletion: () => void
}

type Props = AccountActions & {
  activeTab: TabId
  onTabChange: (tab: TabId) => void
  children: ReactNode
  /** PCではフォルダ画面にグラフがあるので、値段推移を出さない */
  hiddenTabs?: TabId[]
}

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rm-focus)]'

const Brand = () => (
  <span className="flex items-center gap-2">
    <Tags aria-hidden="true" className="h-6 w-6 text-[var(--rm-primary)]" />
    <span className="text-lg font-bold text-[var(--rm-text-primary)]">
      単価メモ
    </span>
  </span>
)

/** スマホ用のアカウントメニュー。下部のタブバーは画面の切り替えだけに使う */
function AccountMenu({
  isDemo,
  userLabel,
  onLogout,
  onOpenDataHandling,
  onOpenDeletion,
}: AccountActions) {
  const [isOpen, setIsOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const closeOnOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !menuRef.current?.contains(event.target)
      ) {
        setIsOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [isOpen])

  const choose = (action: () => void) => () => {
    setIsOpen(false)
    action()
  }
  const itemClass = `flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-sm font-bold ${focusRing}`

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        aria-label="アカウント"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className={`flex h-11 w-11 items-center justify-center rounded-md text-[var(--rm-text-secondary)] hover:bg-[var(--rm-surface-muted)] ${focusRing}`}
      >
        <CircleUser aria-hidden="true" className="h-6 w-6" />
      </button>
      {isOpen && (
        <div className="rm-pop absolute right-0 top-11 z-50 w-64 rounded-[var(--rm-radius-panel)] border border-[var(--rm-border-subtle)] bg-[var(--rm-surface)] p-2 shadow-[var(--rm-shadow-popover)]">
          {!isDemo && (
            <p className="truncate px-2 py-2 text-sm text-[var(--rm-text-secondary)]">
              {userLabel}
            </p>
          )}
          <button
            type="button"
            onClick={choose(onOpenDataHandling)}
            className={`${itemClass} text-[var(--rm-text-secondary)] hover:bg-[var(--rm-surface-muted)]`}
          >
            <ShieldCheck aria-hidden="true" className="h-4 w-4" />
            データの取り扱い
          </button>
          <button
            type="button"
            onClick={choose(onOpenDeletion)}
            className={`${itemClass} text-[var(--rm-text-secondary)] hover:bg-[var(--rm-surface-muted)]`}
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            データの削除
          </button>
          <button
            type="button"
            onClick={choose(onLogout)}
            className={`${itemClass} text-[var(--rm-danger)] hover:bg-[var(--rm-danger-subtle)]`}
          >
            <LogOut aria-hidden="true" className="h-4 w-4" />
            {isDemo ? 'デモを終了' : 'ログアウト'}
          </button>
        </div>
      )}
    </div>
  )
}

export function MainLayout({
  activeTab,
  onTabChange,
  children,
  hiddenTabs = [],
  ...account
}: Props) {
  const { isDemo, userLabel, onLogout, onOpenDataHandling, onOpenDeletion } = account
  const visibleTabs = TABS.filter((tab) => !hiddenTabs.includes(tab.id))
  const activeIndex = visibleTabs.findIndex((tab) => tab.id === activeTab)
  const accountItemClass = `mt-1 flex h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-bold text-[var(--rm-text-secondary)] ${focusRing}`

  return (
    <div className="min-h-dvh lg:flex">
      {/* PC: 左のサイドバーに画面の切り替えとアカウントを置く */}
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-[var(--rm-border-subtle)] bg-[var(--rm-surface)] lg:flex">
        <div className="px-5 py-5">
          <h1>
            <Brand />
          </h1>
        </div>
        <nav
          aria-label="メインナビゲーション"
          className="relative flex flex-1 flex-col gap-1 px-3"
        >
          {/* 選択中の背景は項目の間を滑らせて移す（1項目 44px + 間隔 4px） */}
          <span
            aria-hidden="true"
            className="absolute inset-x-3 top-0 h-11 rounded-md bg-[var(--rm-primary-subtle)] transition-transform duration-200 ease-out"
            style={{ transform: `translateY(${activeIndex * 48}px)` }}
          />
          {visibleTabs.map(({ id, label, description, Icon }) => {
            const isActive = id === activeTab
            return (
              <button
                key={id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onTabChange(id)}
                className={`group relative flex h-11 shrink-0 items-center gap-3 rounded-md px-3 text-sm font-bold transition-colors duration-200 ${focusRing} ${
                  isActive
                    ? 'text-[var(--rm-primary)]'
                    : 'text-[var(--rm-text-secondary)] hover:bg-[var(--rm-surface-muted)] hover:text-[var(--rm-text-primary)]'
                }`}
              >
                <Icon aria-hidden="true" className="h-5 w-5" />
                {label}
                <span
                  aria-hidden="true"
                  className={`ml-auto whitespace-nowrap text-xs font-normal text-[var(--rm-text-secondary)] transition-opacity duration-200 ${
                    isActive
                      ? ''
                      : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
                  }`}
                >
                  {description}
                </span>
              </button>
            )
          })}
        </nav>
        <div className="border-t border-[var(--rm-border-subtle)] px-3 py-3">
          {isDemo ? (
            <p className="rounded-md bg-[var(--rm-primary-subtle)] px-3 py-2 text-sm leading-6 text-[var(--rm-text-primary)] [word-break:auto-phrase]">
              {DEMO_NOTICE}
            </p>
          ) : (
            <p
              className="truncate px-3 py-1 text-xs text-[var(--rm-text-muted)]"
              title={userLabel}
            >
              {userLabel}
            </p>
          )}
          <button
            type="button"
            onClick={onOpenDataHandling}
            className={`${accountItemClass} hover:bg-[var(--rm-surface-muted)] hover:text-[var(--rm-text-primary)]`}
          >
            <ShieldCheck aria-hidden="true" className="h-5 w-5" />
            データの取り扱い
          </button>
          <button
            type="button"
            onClick={onOpenDeletion}
            className={`${accountItemClass} hover:bg-[var(--rm-surface-muted)] hover:text-[var(--rm-text-primary)]`}
          >
            <Trash2 aria-hidden="true" className="h-5 w-5" />
            データの削除
          </button>
          <button
            type="button"
            onClick={onLogout}
            className={`${accountItemClass} hover:bg-[var(--rm-danger-subtle)] hover:text-[var(--rm-danger)]`}
          >
            <LogOut aria-hidden="true" className="h-5 w-5" />
            {isDemo ? 'デモを終了' : 'ログアウト'}
          </button>
        </div>
      </aside>

      {/* スマホ: 上は細いヘッダー、画面の切り替えは下部のタブバー */}
      <header className="sticky top-0 z-40 flex h-12 items-center justify-between border-b border-[var(--rm-border-subtle)] bg-[var(--rm-surface)] pl-4 pr-2 lg:hidden">
        <h1>
          <Brand />
        </h1>
        <AccountMenu {...account} />
      </header>

      {isDemo && (
        <p className="bg-[var(--rm-primary-subtle)] px-4 py-0.5 text-center text-xs text-[var(--rm-text-primary)] lg:hidden">
          {DEMO_NOTICE}
        </p>
      )}

      {/* PCの右の余白は、常に空けてあるスクロールバーの場所と合わせて左と同じになる */}
      <main className="rm-scrollbar-stable min-w-0 flex-1 px-2 pt-2 pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-5 lg:h-dvh lg:overflow-y-auto lg:py-6 lg:pl-8 lg:pr-5">
        <div className="mx-auto w-full max-w-screen-2xl">{children}</div>
      </main>

      <nav
        aria-label="メインナビゲーション"
        className="fixed inset-x-0 bottom-0 z-40 grid border-t border-[var(--rm-border-subtle)] bg-[var(--rm-surface)] pb-[env(safe-area-inset-bottom)] lg:hidden"
        style={{
          gridTemplateColumns: `repeat(${visibleTabs.length}, minmax(0, 1fr))`,
        }}
      >
        <span
          aria-hidden="true"
          className="absolute -top-px left-0 h-0.5 bg-[var(--rm-primary)] transition-transform duration-200 ease-out"
          style={{
            width: `${100 / visibleTabs.length}%`,
            transform: `translateX(${activeIndex * 100}%)`,
          }}
        />
        {visibleTabs.map(({ id, label, Icon }) => {
          const isActive = id === activeTab
          return (
            <button
              key={id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onTabChange(id)}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-bold transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rm-focus)] ${
                isActive
                  ? 'text-[var(--rm-primary)]'
                  : 'text-[var(--rm-text-muted)]'
              }`}
            >
              <Icon
                aria-hidden="true"
                className="h-6 w-6"
                strokeWidth={isActive ? 2.25 : 1.75}
              />
              {label}
            </button>
          )
        })}
      </nav>
    </div>
  )
}
