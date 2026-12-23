# ネコカン君（ねこかんくん）

猫のヒゲによる空間認知を題材とした体験型Webアプリです。体験者が推測した接触回数と実際の接触回数を比較し、一致度をスコアとして表示します。

横向きiPadでの展示用操作とM5Stackによる接触回数の計測に対応します。

## デモモード（ポートフォリオ用）

M5StackやJavaサーバーがなくても、フロントエンドだけで体験できます。

![デモの結果画面。予想8回に対して仮の接触回数は9回。一致度は89%](docs/images/nekokan-demo-result.jpg)

クローン済みのプロジェクトで次のコマンドを実行します。

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

ターミナルの `Local` に表示されたURLに `?demo=1` を付けて開きます（例 `http://localhost:5173/?demo=1`）。静的サイトとして公開するには `npm.cmd run build` で生成した `frontend/dist` の中身を配信します。サブディレクトリに配置する場合は、末尾を `/` にした公開URLにクエリを付けます（例 `https://example.com/nekokan-portfolio/?demo=1`）。

1. 「ひとりであそぶ」か「ふたりであそぶ」を選び、ニックネームと予想した接触回数を入力します。
2. 回答を確定すると、3〜12回からランダムに選んだ仮の接触回数で結果を表示します。
3. 「ランキングをみる」で結果を保存します。右下のネコカン君を押すと、今回の入力と接触回数をリセットしてスタート画面に戻ります。

デモのランキングはブラウザに残り、実機モードのランキングとは別に保存されます。保存できない場合も、その回の結果をランキングで確認し、スタート画面に戻れます。`?demo=1` を外すと実機モードで起動します。

## 主な機能

- スタート画面（キャラクターの瞬き・しっぽのアニメーション）
- ニックネーム入力
- 接触回数の回答入力
- 一致度・結果表示
- ランキング表示（ブラウザのLocalStorageに保存）
- タッチ操作・横向きタブレット向け表示

## 技術スタック

| 分類 | 技術 |
| --- | --- |
| フロントエンド | React 19、TypeScript 6 |
| スタイリング | CSS |
| バックエンド・センサー | Java 11以上、M5Stack、HTTP/JSON |
| 開発・ビルド | Vite 8、Node.js、npm |
| 静的解析 | ESLint |
| ランキング保存 | LocalStorage |
| バージョン管理 | Git、GitHub |

## システム構成

```text
M5Stack → HTTP POST /contact → Javaサーバー（PC:8000）
                                    ↑ /api プロキシ
Windows PC（Viteサーバー）
       │ HTTP / 同一Wi-Fi
       ▼
iPad（Safari）
  ├─ 回答入力・スコア計算
  └─ ランキング保存（LocalStorage）
```

セッションID対応ファームウェアでM5StackのBボタンで確定した接触回数をJavaサーバーから取得します。既定ではm5-01とm5-02の両方の送信が必要です。1台で試験する場合はJavaの起動コマンドの末尾に `m5-01` を追加してください。センサー未接続や通信失敗時は採点せず、再試行を案内します。ランキング終了時のリセットに失敗した場合も再試行が必要です。信頼できるローカルネットワークでのみ使用してください。詳細は [backend/README.md](backend/README.md) を参照してください。

## 初回セットアップ（Windows PowerShell）

Git、Node.js、npm、JDKを事前にインストールしてください。Node.jsはVite 8に対応するバージョンを使用してください。

```powershell
cd $HOME
git clone https://github.com/nekokansoftware/--- nekokan
cd nekokan/frontend
npm.cmd ci
```

すでにクローン済みの場合は再度クローンする必要はありません。

## 起動方法

別のPowerShellでJavaサーバーを起動します。

```powershell
cd $HOME\nekokan
javac backend/SensorReceiver.java
java -cp backend SensorReceiver
```

旧ファームウェアは使用できません。セッションID対応のファームウェアを両端末に書き込んでください。各M5Stackで異なる端末IDを設定し、Bボタンで計測開始・終了してください。Aボタンは確定値の再送です。M5Stackの送信先は `http://<PCのIPv4アドレス>:8000/contact` に設定し、接続を確認してください。

フロントエンドは別のPowerShellで起動します。

```powershell
cd $HOME\nekokan\frontend
npm.cmd run dev -- --host 0.0.0.0
```

PCからはターミナルに表示される `Local` のURLで確認できます。

### iPadで表示する

1. PCとiPadを同じ信頼できるWi-Fi（スマートフォンのテザリング、展示用ルーターなど）に接続します。
2. PCで上記の起動コマンドを実行します。
3. ターミナルの `Network` に表示されたURLをiPadのSafariで開きます。
4. 必要に応じてSafariの共有メニューから「ホーム画面に追加」を選択します。

PCのViteサーバーは起動したままにしてください。IPアドレスはネットワークによって変わるため、接続先を切り替えた場合はURLを確認してください。ホーム画面への追加だけではオフラインでの単独起動はできません。

大学などの共有Wi-Fiでは端末間通信が制限される場合があります。接続できない場合は、テザリングなど別のネットワークを使用してください。開発サーバーをインターネットへ公開したり、ファイアウォール全体を無効にしたりする必要はありません。

## 最新の修正を取り込む

Viteを起動中の場合は、先に `Ctrl + C` で停止します。

```powershell
cd $HOME\nekokan
git pull --ff-only origin main
cd frontend
npm.cmd ci
npm.cmd run dev -- --host 0.0.0.0
```

iPadでページを再読み込みしてください。依存関係に変更がない場合は `npm.cmd ci` を省略できます。

## ディレクトリ構成（主要ファイル）

```text
frontend/
├── public/                  # 画像素材
├── src/
│   ├── components/          # スタート・名前入力・回答画面など
│   ├── pages/               # 結果・ランキング画面
│   ├── styles/              # レスポンシブ表示・遷移演出
│   ├── utils/
│   │   └── rankingStorage.ts
│   ├── assets/              # 画像素材
│   └── App.tsx              # 画面遷移・状態管理
└── package.json
```

## スコア計算

回答回数と実際の接触回数の小さい方を大きい方で割り、100を掛けて整数に四捨五入します。両方が0回の場合も正解なので100%です。たとえば、予想5回・実測5回なら100点、予想3回・実測5回なら60点です。

ランキングはスコアの降順で表示され、同点の場合は今回の体験者を優先し、それ以外は登録時刻順になります。記録はアクセスしたブラウザの保存領域に保持されるため、別端末や別URLとは自動同期されません。

旧ルールの記録は保存したまま、現在のランキングから除外します。実機モードのCSV出力には旧記録も含まれ、末尾の「採点ルール」列で区別できます。

## 開発時の確認

```powershell
npm.cmd run build
npm.cmd test
npm.cmd run lint
```

ブラウザでデモと実機モードの回帰テストを実行するには、`frontend` で次のコマンドを実行します。実機モードのテストではセンサーAPIの応答を模擬します。

```powershell
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

展示前には、スタートボタン、名前入力、回答入力、画面遷移、結果表示、ランキング、タッチ判定を実機で確認してください。接触回数の取得、リセット、通信切断からの復帰も確認してください。

タブレット向けの変更は `nekoka_tablet` ブランチで管理し、mainへの反映はチームで確認したうえで行います。
