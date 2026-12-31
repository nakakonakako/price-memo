# 仕様: フォルダタブ（品目名・店名カタログ）

最終更新: 2026-12-31

関連: [project-overview.md](./project-overview.md) / [spec-shopping-memo.md](./spec-shopping-memo.md)

## 1. 役割

フォルダタブは **記録データのハブ** である。

| 概念 | テーブル | 意味 |
|------|----------|------|
| 品目名（フォルダ） | `price_folders` | 比較したい商品集合の棚。記録は必ずここに属する |
| 店名（店舗） | `price_stores` | 店舗名の正規カタログ。記録の `store_name` と整合させる |
| 記録 | `price_records` | 購入日・店・値段・数量などの厳密データ |

買い物メモの一覧は **別管理**（`price_memo_items`）。フォルダタブで棚を作っても、メモに載せない限り店頭一覧には出ない。

## 2. UI 構成

### 2.1 一覧

**品目ごと / 店ごと** を切り替える（`SegmentedControl`）。中身の構成は共通。

- 「フォルダを追加」「店を追加」… 名前を入れて保存するまで何も作らない（`CatalogNameDialog`）
- 検索欄 … 常に表示。表示中の一覧だけを対象に、かな横断で絞り込む（`lib/kanaSearch.ts`）
- 並び … **新しい順** または **名前順**（`SegmentedControl`）
- 行 … 名前と記録の件数。行のどこを押しても詳細を開く。件数が未取得のあいだは出さない（0件と見分ける）
- データがないときは、何のために作るかを一文で示す（`EmptyState`）。取得に失敗したときは再試行を出す（`LoadError`）

### 2.1b 詳細

| 画面 | 表示 |
|------|------|
| PC | 一覧の右に常に出す。開いていなければ一覧の先頭を出す |
| スマホ | 一覧と入れ替えて出す。「一覧へ戻る」で戻る |

- 見出しに **名前変更・削除・記録を追加** を置く
- 品目の詳細（PC）には値段推移のグラフと店ごとの単価を出す。1536px 以上ではグラフと記録を横に並べる
- 記録は **購入日の新しい順**。購入日、店名（店の詳細では品目名）、単価（g / ml は100あたり）、総額と内容量、補足を最初から全文出す
- 記録ごとに **複製・編集**。編集はモーダルで、**品目の変更** もできる
- 買い物メモの「履歴」からも開く。`App` が要求 id 付きの一時要求を持ち、このタブが表示中で対象フォルダの読み込みが終わったあとだけ `openFolderDetail` で開く。同じフォルダへの再要求も id が変わるので再度開く
- 記録は `listAllRecords` から派生させる。全件が未取得のときだけ `listRecords` で補い、失敗したら再試行を出す

### 2.1d パフォーマンス・タブ同期

- タブはアンマウントせず keep-alive（`App.tsx`）。初回訪問時だけマウント
- 認証済み画面と店舗キャッシュは `session.user.id` ごとに分離する。ユーザー切替時は keep-alive 画面と店舗キャッシュを破棄し、同じユーザーのトークン更新では維持する。切替前に始まった店舗取得結果は新しいユーザーへ渡さない
- フォルダ／記録の変更は `lib/catalogSync.ts` の revision。他タブを再表示したとき差分があれば静かに再取得
- 別デバイスなど外部からの更新は `lib/resumeSync.ts`（`visibilitychange` / `window.focus` / `pageshow`）でフォルダ・全記録・店舗を再取得。表示中タブは復帰直後、非表示の keep-alive タブは次に表示時。`catalogSync` revision とは別経路
- 品目（フォルダ）の **DB 削除** 成功時は、呼び出し開始時の認証 `user_id` と `folder_id` を含む folder-delete 通知を同期的に送り、続けて folders revision も上げる。DB 削除失敗時・**0 件削除**（既に消えている／RLS で見えない）時は通知も revision も上げない。削除 API は **非冪等**（0 件を成功扱いしない）。認証ユーザーが切り替わったあとに完了した古い削除は通知しない
- **同時編集の排他（CAS）** は `updated_at` だけでは保証できない（`price_records` に更新 trigger がなく、書き込み経路・時刻表現が混在する）。完全な編集排他は receipt-manager 側の revision／trigger／RPC 等が必要で、現段階の price-memo では未実装。フロントは 0 件更新・削除の誤成功防止と、対象なし時の安全な再取得・メッセージに限定する
- 店舗一覧は `storesCache`（`StoreField` / `ensureStore` で共有）。店舗の作成・改名・削除は stores revision で通知し、マウント済み StoreField と keep-alive の店舗カタログをキャッシュから同期
- 値段推移パネル（recharts）は lazy 分割。開いたときだけ読み込み

### 2.2 名前と読み仮名

- フォルダ名 `name` と任意の読み仮名 `reading` は別項目として保存
- 一覧表示は `name` をそのまま（括弧も通常文字）
- 読み仮名欄は初期状態で閉じ、「読み仮名を追加」で展開。設定済みなら自動で展開する。何に使われるかを追加・変更のダイアログに書く
- 読み仮名の自動生成・推測はしない。未入力または空白だけの場合は DB に `NULL` を保存
- 検索はフォルダ名と明示設定された読み仮名を対象
- 名前順は明示設定された読み仮名を優先し、未設定ならフォルダ名を使用

### 2.3 店の詳細

- その店の記録を全フォルダから集めて出す
- 記録の追加では `FolderField` で品目を選ぶか、未登録名をその場で 1 回だけ作成する。店名は `fixedStoreName` で固定
- 店名変更時は、同店名の既存記録の `store_name` も一括更新

### 2.5 削除

| 対象 | ボタン | スマホの左スワイプ |
|------|--------|--------------------|
| 品目 | 詳細の見出し → 確認 | 一覧の行 → 確認 |
| 店 | 詳細の見出し → 確認（記録は残る） | 一覧の行 → 確認 |
| 記録 | PC は行のごみ箱、共通で編集モーダルの「削除」→ 確認 | 詳細の行 → その場で削除 |

ドラッグでの削除はこの画面では使わない。`SwipeToDeleteRow` は幅の約 45%（最低 96px）以上で確定し、未満なら元に戻る。

## 3. 記録の追加・編集モーダル

- `RecordForm` … 購入日は `DateInput`（`grid-cols-1` / `sm:grid-cols-2`、列は `min-width: 0`）。枠線・余白はラッパー側。ネイティブ日付入力に padding は付けない
- 内容量と単位は横並び。単位列はやや広め（`6.5rem`）
- 単位「その他…」は内容量行の下にインライン入力（`UnitField`、モーダルなし）

## 4. 店舗名の入力（アプリ全体）

記録保存時の店舗は **自由入力ではなくカタログ指定** を基本とする。

- UI: `StoreField`（検索＋一覧から選択、未登録は「〇〇を店に登録」）
- 保存時: `ensureStore` で `price_stores` に登録し、正規名を `price_records.store_name` に書く
- 店舗改名: `rename_price_store` RPC で店舗カタログと同名の価格記録を原子的に更新する。成功後は店舗キャッシュと記録リビジョンを同期し、失敗時は最新カタログを再照合する
- 既存記録からのバックフィルで `price_stores` を初期化済み

対象画面: フォルダタブの記録モーダル、買い物メモの保存フォーム など。

## 6. 実装パス

他端末のフォルダ・記録変更はPrivate Broadcastを無効化信号として扱い、表示中は既存APIからフォルダ／全記録を再取得する。店舗変更は共有店舗キャッシュのforce取得をStoreFieldとフォルダ画面へ反映する。非表示keep-alive画面は再表示時に取得し、フォームや展開状態を維持する（[Realtime同期仕様](./spec-realtime-sync.md)）。

| 領域 | パス |
|------|------|
| フォルダタブ UI | `frontend/src/features/folders/components/FoldersPage.tsx` |
| 一覧の行 / 記録の行 / 名前のダイアログ | 同じ場所の `CatalogListRow.tsx` / `CatalogRecordRow.tsx` / `CatalogNameDialog.tsx` |
| 推移パネル | `frontend/src/features/trends/components/FolderTrendPanel.tsx` |
| フォルダ API / hook | `frontend/src/features/folders/` |
| 店舗 API | `frontend/src/features/stores/` |
| 店舗入力 | `frontend/src/components/StoreField.tsx` |
| 品目入力 | `frontend/src/components/FolderField.tsx` |
| 記録フォーム | `frontend/src/features/records/components/RecordForm.tsx` |
| 単位入力 | `frontend/src/features/records/components/UnitField.tsx` |
| 読み付き名前 | `frontend/src/features/folders/utils/folderName.ts` |
| かな検索 | `frontend/src/lib/kanaSearch.ts` |
| タブ間同期 | `frontend/src/lib/catalogSync.ts` |
| 店舗キャッシュ | `frontend/src/features/stores/api/storesCache.ts` |
| 短い日付 | `formatShortRecordedAt`（`features/records/utils/unitPrice.ts`） |
| ページ上部へ | `frontend/src/components/ScrollToTopButton.tsx` |
| スワイプ削除 | `frontend/src/components/catalog/SwipeToDeleteRow.tsx` |

## 7. 変更履歴

| 日付 | 内容 |
|------|------|
| 2026-12-31 | PC を一覧と詳細の2列に変更。カード・直近プレビュー・分割アニメーション・ドラッグ削除を廃止し、名前変更・削除・追加をボタンに統一。検索は常時表示で、表示中の一覧だけを対象に変更 |
| 2026-10-21 | フォルダ名と任意の読み仮名を分離し、括弧を含む名前の表示・検索・ソート規則を更新 |
| 2026-10-18 | 削除 API の非冪等（0 件は MissingTarget）と、同時編集 CAS 未実装の境界を追記 |
| 2026-10-16 | フォルダ DB 削除成功時の folder-delete 通知と folders revision の併用を追記 |
| 2026-10-10 | 店舗改名を `rename_price_store` RPC に統合し、価格記録との原子的な更新とキャッシュ再照合を追記 |
| 2026-10-08 | 店名起点の記録追加を `FolderField` に統合（select＋別作成 UI 廃止）。店名固定・品目 1 操作 1 回作成。プレビュー記録行の操作が親カード開閉に伝播しないよう修正 |
| 2026-10-07 | 店名カード／詳細の記録追加モーダルで、既存フォルダ選択に加えインライン品目作成を追加。0 件時もモーダル内で作成可能 |
| 2026-10-07 | 買い物メモの「フォルダへ」から `openFolderDetail` で品目詳細を開く入口を追記 |
| 2026-09-27 | 購入日とレシート検索の日付欄は `DateInput`。余白はラッパー、ネイティブ `input type="date"` は padding なし |
| 2026-09-27 | プレビューの記録行は折りたたみ初期で要約押下により全文表示。展開時の日付・値段はアイコン行で縦中央、補足なしは折りたたみ時と同じ高さ。詳細は最初から全文でタップ開閉なし |
| 2026-09-26 | 店舗の作成・改名・削除を stores revision で StoreField と keep-alive 画面へ同期 |
| 2026-09-06 | パフォーマンス: keep-alive・catalogSync・storesCache・allRecords 派生・推移 lazy。詳細は同一タブ内状態である旨を明記 |
| 2026-09-06 | プレビュー1行化（短い日付・単価非表示）。PCゴミ箱はドラッグ中のみ（メモと同型）。ScrollToTop は四角。記録並べ替え廃止・購入日降順 |
| 2026-09-06 | 記録一覧の並べ替え廃止。表示は購入日降順固定 |
| 2026-09-06 | 直近3件プレビュー展開＋件数/ボタンで詳細。詳細オープン時は先頭へスクロール。ScrollToTop |
| 2026-09-06 | 詳細ビュー（展開廃止・仮）。検索をフォルダ/店舗横断に統合。検索中は新規＋非表示 |
| 2026-09-06 | 店名検索中も新規＋カードを非表示（品目側と揃える） |
| 2026-09-01 | 検索を虫眼鏡トグル＋かな横断に。推移パネルは店舗一覧化。PC/スマホで削除操作を分岐。ドラッグ時の空き行修正 |
| 2026-08-29 | PC で値段推移タブ廃止（分割パネルに統合）。展開アニメーション。記録複製・フォルダ間移動 |
| 2026-08-28 | 品目名／店名切替、店舗カタログ、検索・並び、記録モーダル編集、削除確認 |
| 2026-08-28 | フォルダ並べ替えドラッグ廃止（ゴミ箱のみ）。読み付きフォルダ名 |
