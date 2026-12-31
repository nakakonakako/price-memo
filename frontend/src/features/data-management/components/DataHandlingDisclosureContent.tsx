/** Shared copy for the in-app「データの取り扱い」dialog (Auth + データ管理). */
export const DATA_HANDLING_DISCLOSURE_TEST_ID = 'data-handling-disclosure-content'

export function DataHandlingDisclosureContent() {
  return (
    <div
      className="text-[15px] leading-[1.8] text-[var(--rm-text-secondary)] sm:text-base"
      data-testid={DATA_HANDLING_DISCLOSURE_TEST_ID}
    >
      <section className="space-y-3">
        <h3 className="text-base font-bold text-[var(--rm-text-primary)]">
          1. 取得する情報と利用目的
        </h3>
        <p>
          本アプリでは、利用者が登録した商品フォルダ、店舗情報、価格記録、買い物メモを取得・保存します。
        </p>
        <p>
          価格記録には、購入日、価格、数量、単位、任意で入力されたメモなどが含まれます。
        </p>
        <p>
          これらの情報は、商品の単価比較、価格推移の表示、店舗別の記録管理、買い物メモの提供に使用します。
        </p>
        <p>
          このほか、アクセスの傾向と表示の速さを把握するため、見たページ、参照元のサイト、国、ブラウザや端末の種類、表示の速さを取得します。
        </p>
      </section>

      <section className="mt-7 space-y-3 border-t border-[var(--rm-border-subtle)] pt-3">
        <h3 className="text-base font-bold text-[var(--rm-text-primary)]">
          2. データの保存先と外部サービス
        </h3>
        <p>
          登録されたデータは、Supabaseが提供するデータベースに保存します。データへのアクセスは利用者ごとに制限し、他の利用者による閲覧や変更を防止する仕組みを設けています。
        </p>
        <p>
          認証にはGoogleの認証サービスおよびSupabase Authを使用します。ログイン状態の維持に必要な情報はブラウザに保存され、画面表示や入力途中の情報はアプリの利用中に一時的に保持されます。
        </p>
        <p>
          アプリの配信とアクセス解析には、Cloudflareのサービス（Web Analyticsなど）を使用します。本アプリとの通信はCloudflareを経由します。
        </p>
        <p>
          レシート管理アプリの購入履歴を検索・参照する機能は現在提供していません。
        </p>
        <p>
          ログインせずに試すデモでは、入力した内容をブラウザの中だけで扱います。データベースには送信せず、再読み込みするかデモを終了すると消えます。
        </p>
        <p>本アプリからGoogle Geminiへのデータ送信は行いません。</p>
      </section>

      <section className="mt-7 space-y-3 border-t border-[var(--rm-border-subtle)] pt-3">
        <h3 className="text-base font-bold text-[var(--rm-text-primary)]">
          3. データの保持と削除
        </h3>
        <p>
          登録された商品フォルダ、価格記録、店舗情報、買い物メモについて、保存期限や定期的な自動削除は設定していません。
        </p>
        <p>
          利用者は、アプリ内の操作により個別のデータを削除できます。また、「データの削除」から、本アプリに登録したデータを一括削除できます。
        </p>
        <p>
          削除処理は、データベースに保存された対象データに対して実行されます。ただし、バックアップやサービス運用上のログについては、削除後も一定期間情報が残る場合があります。
        </p>
      </section>
    </div>
  )
}
