import { useEffect, type ReactNode } from 'react'
import { ExternalLink as ExternalLinkIcon, Tags } from 'lucide-react'

const ISSUES_URL = 'https://github.com/nakakonakako/price-memo/issues'
const CONTACT_EMAIL = 'kotamina2016@gmail.com'

const linkClass =
  'rounded-sm font-bold text-[var(--rm-primary)] underline underline-offset-2 hover:text-[var(--rm-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rm-focus)]'

const Section = ({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) => (
  <section className="space-y-3 border-t border-[var(--rm-border-subtle)] py-6">
    <h2 className="text-lg font-bold">{title}</h2>
    {children}
  </section>
)

const List = ({ children }: { children: ReactNode }) => (
  <ul className="list-disc space-y-2 pl-5">{children}</ul>
)

const ExternalLink = ({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) => (
  <a href={href} target="_blank" rel="noreferrer" className={linkClass}>
    {children}
  </a>
)

/** 外部サービスの規約など。説明の文に続けず、1行で置く */
const SourceLink = ({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm text-[var(--rm-primary)] underline underline-offset-2 hover:text-[var(--rm-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rm-focus)]"
  >
    {children}
    <ExternalLinkIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
  </a>
)

const SERVICES = [
  {
    name: 'Supabase',
    company: 'Supabase, Inc.',
    use: 'ログインとデータの保存に使います。',
    policyUrl: 'https://supabase.com/privacy',
  },
  {
    name: 'Google',
    company: 'Google LLC',
    use: 'ログインに使います。',
    policyUrl: 'https://policies.google.com/privacy?hl=ja',
  },
  {
    name: 'Cloudflare',
    company: 'Cloudflare, Inc.',
    use: 'アプリの配信とアクセス解析（Web Analytics）に使います。アプリとの通信はCloudflareを経由します。',
    policyUrl: 'https://www.cloudflare.com/ja-jp/privacypolicy/',
  },
]

/** ログインなしで開ける公開ページ（/privacy）。データの扱いを変えたら、内容と改定日も直す */
export function PrivacyPolicyPage() {
  useEffect(() => {
    document.title = 'プライバシーポリシー | 単価メモ'
  }, [])

  return (
    <div className="min-h-dvh bg-[var(--rm-surface)] text-[var(--rm-text-primary)]">
      <header className="border-b border-[var(--rm-border-subtle)]">
        <div className="mx-auto max-w-3xl px-4 py-1.5 sm:px-6">
          <a
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-md text-lg font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rm-focus)]"
          >
            <Tags
              aria-hidden="true"
              className="h-6 w-6 text-[var(--rm-primary)]"
            />
            単価メモ
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-16 pt-8 leading-7 sm:px-6">
        <h1 className="text-2xl font-bold">プライバシーポリシー</h1>
        <p className="py-6">
          「単価メモ」は、商品の値段と内容量を記録し、単価を比べるためのアプリです。このページでは、利用者の情報の扱いを説明します。
        </p>

        <Section title="取得する情報">
          <List>
            <li>
              Googleアカウントの名前、メールアドレス、プロフィール画像、アカウントの識別子
            </li>
            <li>値段の記録（購入日、店名、値段、内容量、単位、補足）</li>
            <li>
              フォルダの名前と読み仮名、店の名前、買い物メモの内容と並び順
            </li>
            <li>サーバーへの接続記録（IPアドレスなど）</li>
            <li>
              アクセス解析の情報（見たページ、参照元のサイト、国、ブラウザや端末の種類、表示の速さ）
            </li>
          </List>
          <p>
            「ログインせずに試す」で入力した内容は、ブラウザの中だけで扱い、データベースには保存しません。
          </p>
        </Section>

        <Section title="利用目的">
          <List>
            <li>ログインと本人の確認</li>
            <li>値段の記録、検索、単価の比較と推移の表示</li>
            <li>不正利用の防止、不具合の調査、問い合わせへの対応</li>
            <li>アクセスの傾向と表示の速さの把握</li>
          </List>
          <p>広告には使いません。広告のサービスも入れていません。</p>
        </Section>

        <Section title="利用する外部サービス">
          <p>
            次のサービスにデータを送ります。いずれも米国の会社が提供し、データが日本国外で扱われることがあります。
          </p>
          <ul className="divide-y divide-[var(--rm-border-subtle)] border-y border-[var(--rm-border-subtle)]">
            {SERVICES.map(({ name, company, use, policyUrl }) => (
              <li key={name} className="pb-1 pt-3">
                <h3 className="font-bold">
                  {name}
                  <span className="ml-2 text-sm font-normal text-[var(--rm-text-secondary)]">
                    {company}
                  </span>
                </h3>
                <p>{use}</p>
                <SourceLink href={policyUrl}>
                  {name}のプライバシーポリシー
                </SourceLink>
              </li>
            ))}
          </ul>
          <p>
            AI機能はなく、記録した内容をGoogleのGemini
            APIなどのAIサービスには送りません。
          </p>
          <p>
            このほか、法令で求められた場合を除き、本人の同意なく第三者にデータを渡しません。
          </p>
        </Section>

        <Section title="「AI家計簿」も使っている方へ">
          <p>
            「
            <ExternalLink href="https://receipt.avantgardechan.com/">
              AI家計簿
            </ExternalLink>
            」は、同じ運営者が公開している、レシートやカード明細を記録する別のアプリです。アカウントとデータベースを共有しているため、アカウントを削除すると「AI家計簿」のデータも削除されます。単価メモだけを使っている方には関係ありません。
          </p>
        </Section>

        <Section title="安全管理">
          <List>
            <li>通信を暗号化しています。</li>
            <li>
              データベースは、本人のデータだけを読み書きできるように制限しています。
            </li>
            <li>
              運営者がデータを見るのは、不具合の調査や問い合わせへの対応に必要な場合だけです。
            </li>
          </List>
        </Section>

        <Section title="保存期間と削除">
          <p>
            記録したデータは、削除されるまで保存します。値段の記録、フォルダ、店は、フォルダの画面から1件ずつ削除できます。すべてのデータやアカウントは、ログイン後の「データの削除」から削除できます。
          </p>
          <p>
            データの開示、訂正、利用停止なども、下のメールアドレスで受け付けます。手数料はかかりません。
          </p>
        </Section>

        <Section title="運営者と連絡先">
          <p>
            運営者:
            nakakonakako（個人）。氏名と住所は、請求があれば遅滞なくお答えします。
          </p>
          <List>
            <li>
              個人情報に関する連絡、苦情:{' '}
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className={`${linkClass} break-all`}
              >
                {CONTACT_EMAIL}
              </a>
            </li>
            <li>
              不具合の報告、機能の要望:{' '}
              <ExternalLink href={ISSUES_URL}>GitHubのIssue</ExternalLink>
              （公開されるため、個人情報は書かないでください）
            </li>
          </List>
        </Section>

        <Section title="改定">
          <p>内容を変えたときは、このページと改定日を更新します。</p>
          <p className="text-[var(--rm-text-secondary)]">
            制定日: 2026年12月31日、改定日: 2026年12月31日
          </p>
        </Section>
      </main>
    </div>
  )
}
