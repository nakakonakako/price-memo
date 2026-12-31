# 仕様: データ管理

最終更新: 2026-12-31

関連: [project-overview.md](./project-overview.md) / [spec-split-receipt-and-unit-price.md](./spec-split-receipt-and-unit-price.md)

## 1. price-memoデータの全削除

サイドバー（スマホは右上のアカウントメニュー）の「データの削除」から開くダイアログ（`DataDeletionDialog`）で、ログイン中のユーザーが自身のprice-memoデータを任意のタイミングで削除できる。自動削除・保持期限による削除は行わない。

対象テーブルは `price_memo_items`、`price_records`、`price_folders`、`price_stores`。`public.delete_my_price_memo_data()` は引数を受けず、`auth.uid()` と既存RLSでユーザーを限定する。4テーブルの削除を1回のRPC内で行い、失敗時はPostgreSQLのトランザクションにより全件ロールバックする。関数は `SECURITY INVOKER`、空の `search_path` で、実行権限は `authenticated` のみに付与する。

削除後もSupabase Authのアカウントとログインセッションを維持する。receipt-manager側のレシート・CSV・チャットデータおよび他のユーザーの行には触れない。価格記録からレシート明細への参照は削除される価格記録側にあるため、レシートデータ自体は残る。

### アカウントの削除

同じダイアログから、アカウントも削除できる。`public.delete_my_account()` は引数を受けず、`auth.uid()` の本人だけを対象とする（`SECURITY DEFINER`、実行権限は `authenticated` のみ）。`auth.users` の行を消し、単価メモの4テーブルは既存の `ON DELETE CASCADE` で消える。

アカウントは AI家計簿 と共有しているため、AI家計簿 のレシートやカード明細も消える。確認ダイアログで必ずこれを伝える。成功後は、この端末のログイン情報を消してログイン画面に戻る。

## 2. 確認と結果

- ダイアログに「単価メモのデータ」と「アカウント」の2つを並べ、それぞれの削除範囲を示す。どちらのボタンも確認を出し、「削除する」で実行する。
- 実行中は送信を無効化する。
- エラー時は成功扱いにせず、確認を開いたままエラーを表示する。
- 成功時は店舗キャッシュを無効化し、買い物メモ・フォルダ・値段推移の画面状態を再生成して買い物メモへ戻り、トーストで知らせる。セッションは維持する。
- RPC応答前に認証ユーザーが切り替わった場合、完了結果を切替先ユーザーの画面に反映しない。

## 3. プライバシーポリシー

`/privacy`（`frontend/src/components/PrivacyPolicyPage.tsx`）に、ログインなしで開ける公開ページとして置く。ログイン画面、サイドバー、アカウントメニューからリンクする。名前、URL、節の構成、文言は AI家計簿 の同じページにそろえる。

単価メモには AI機能がないため、AI家計簿 のページにある Gemini API の説明と対象年齢の節は置かない。取得する情報、外部サービス、削除方法を変えるときは、内容と改定日を更新する。アクセス解析は、本番の配信時に Cloudflare が Web Analytics のスクリプトを足す（コードにはない）。

## 4. migrationの管理

共有DBのmigration inventoryとSQLの正本は `shared-supabase-db/supabase/migrations/`、price-memoのDB契約正本は `db-contracts/price-memo.json`。hosted Dev/Prodへのmigration適用は、shared-supabase-dbの保護された手動Writer workflowだけが担当する。receipt-managerに旧Writer経路は残っておらず、price-memoにもhosted DB Writer経路はない。price-memo側はmigrationを作成・保持・適用せず、DBへのpushも行わない。

Dev/Prod Writer資格情報のread-only接続・identity検証は成功済みだが、保護Writer workflowによる`PENDING` migrationの実適用は未検証。Writerの接続確認はmigration適用の証明ではない。

本番deploy workflowはshared-supabase-dbのReader gateを使い、price-memoのデプロイ対象commitに対応するDB契約、Prod DB identity、shared migration履歴の`IN_SYNC`をbuild前に検証する。検証に失敗した場合はimage build/pushとdeployを行わない。このgateはReader専用で、migration適用や業務データ読取を行わない。詳細なEnvironment設定、実行順序、失敗時の確認手順は [project-overview.md](./project-overview.md#73-本番docker-compose--github-actions) を参照する。

ローカルSQL検証には隔離された使い捨てPostgreSQL database/clusterを使用し、共有DBやhosted DBには接続しない。
