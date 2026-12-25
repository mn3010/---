# ネコカン君（NEKOKAN）

猫のヒゲを題材に、**センサーが何回触れたかを予想し、実測との一致度を競う展示用Webアプリ**です。M5Stackで接触回数を計測し、横向きのiPadで予想の入力、結果の確認、ランキング表示まで行えます。

公立はこだて未来大学のプロジェクト学習で、富士サファリパークでの展示に向けてチームで開発しました。

## デモ

**公開デモ** [https://mn3010.github.io/nekokan-webapp/?demo=1](https://mn3010.github.io/nekokan-webapp/?demo=1)

機材の準備やインストールは不要です。名前の入力から結果表示、ランキング、再プレイまで体験できます。[ローカルでデモを起動する](#ローカルでデモを起動する)

![デモの結果画面。予想8回に対して仮の接触回数は9回。一致度は89%](docs/images/nekokan-demo-result.jpg)

デモでは、回答を確定するとブラウザが3〜12回の仮の接触回数を生成します。「ランキングをみる」で結果を保存し、ランキング画面の右下にいるネコカン君を押すと、スタートに戻れます。

## 担当範囲

ソフトウェア班のリーダーとして、チーム内の仕様検討と開発を担当しました。

- 子どもでも操作しやすいよう、PC操作から横向きiPadでのタッチ操作への変更を提案
- 来場者が迷わず進めるよう、入力画面の構成やボタン配置、操作の流れを見直し
- ハードウェア班との連携・仕様調整
- 展示環境を想定した動作確認と改善

チーム制作時の採点方法、結果表示、ランキングは、ほかのチームメンバーが担当しました。

## 開発背景と目的

猫がヒゲを使って周囲を認識する仕組みを、子どもから大人まで遊びながら学べる展示を目指しました。来場者が接触回数を予想して実測値と比べ、結果を見たあとに繰り返し体験できる流れにしています。

ポートフォリオ版では、会場外からも試せるデモを用意し、予想の正確さに基づく採点と、配信先や保存エラーを想定したブラウザテストを整備しました。

## 技術スタック

| 分類 | 技術 |
| --- | --- |
| フロントエンド | React 19、TypeScript 6、CSS、Vite 8 |
| 計測と通信 | M5Stack、Java 11以上、HTTP/JSON |
| ランキング | ブラウザのLocalStorage |
| 検証 | Node.jsのテストランナー、Playwright、ESLint |

## システム構成

```mermaid
flowchart LR
    M5["M5Stack"] -->|"POST /contact"| Java["Javaサーバー"]
    Web["Reactアプリ"] <-->|"/api"| Proxy["Viteのプロキシ"]
    Proxy <--> Java
    Demo["ブラウザ内の仮データ"] -->|"デモモード"| Web
    Web --> Storage["LocalStorage"]
```

展示では、Javaサーバーがその回に必要な端末の確定値を受け取り、Reactアプリが合計を使って採点します。デモモードでは、ブラウザ内の仮データを同じ結果画面とランキングに渡します。

## 技術的な工夫

- **計測報告の再送と遅延に対応する。** リセット前のセッションIDで届いた報告を拒否し、同じ回・同じ端末からの同じ値は一度だけ集計します。回答確定時に必要な端末の報告がそろっていない場合や通信に失敗した場合は、再試行を案内します。[センサー連携の仕様](backend/README.md)
- **保存に失敗しても体験を続けられる。** デモと実機で保存先を分けています。容量超過や保存領域へのアクセス拒否が起きても、その回の順位とエラーを表示し、スタートに戻れます。[ランキングの保存処理](frontend/src/utils/rankingStorage.ts)
- **予想の正確さを採点する。** 予想と接触回数の小さい方を大きい方で割り、100を掛けて整数に四捨五入します。予想5回・実測3回なら60点で、両方が0回なら100点です。旧採点ルールの記録は順位の集計から外し、実機モードのCSVでは採点ルールを区別して出力します。[結果画面](frontend/src/pages/Result.tsx)
- **サブディレクトリでも配信できる。** ビルド後のJavaScript、CSS、画像を相対パスで読み込むことで、配信先がドメイン直下でもサブディレクトリでも起動できます。[Viteの設定](frontend/vite.config.ts)

## テスト・品質管理

| 確認項目 | テスト内容 |
| --- | --- |
| 採点 | 一致、0回、予想と実測の大小、四捨五入、結果画面の文言 |
| ブラウザ操作 | サブディレクトリ配信、デモの一連の操作、センサーAPIを呼ばないこと、保存失敗からの復帰、旧記録のCSV |
| Javaサーバー | 再送の重複防止、旧セッションの拒否、複数端末の同時送信、端末数の切り替え |

実機モードのブラウザテストではセンサーAPIの応答を模擬します。採点とブラウザ操作は `frontend`、Javaのテストはリポジトリのルートで実行します。

```powershell
cd frontend
npm.cmd ci
npm.cmd run lint
npm.cmd test
npx.cmd playwright install chromium
npm.cmd run test:e2e
cd ..
node --test backend/SensorReceiver.test.mjs
```

`test:e2e` は本番ビルドも実行します。Javaのテストを動かすにはJDK 11以上が必要です。

## 起動方法

### ローカルでデモを起動する

GitとNode.js 20.19以上の20系、または22.12以上が必要です。以下はWindows PowerShellの例です。クローン済みの場合は、リポジトリのルートから `cd frontend` 以降を実行します。

```powershell
git clone https://github.com/mn3010/nekokan-webapp.git
cd nekokan-webapp
cd frontend
npm.cmd ci
npm.cmd run dev
```

ターミナルに表示された `Local` のURLに `?demo=1` を付けます。既定のポートで起動した場合は [http://localhost:5173/?demo=1](http://localhost:5173/?demo=1) です。

<details>
<summary>展示用の実機を起動する</summary>

JDK 11以上と、セッションID対応のファームウェアを書き込んだM5Stackを使います。リポジトリのルートでJavaサーバーを起動します。1台で試験する場合は、起動コマンドの末尾に使用する端末ID（`m5-01` または `m5-02`）を追加します。

```powershell
javac backend/SensorReceiver.java
java -cp backend SensorReceiver
```

別のPowerShellで `frontend` に移動し、`npm.cmd ci` と `npm.cmd run dev -- --host 0.0.0.0` を実行します。PCとiPadを同じ信頼できるWi-Fiにつなぎ、Viteの `Network` に表示されたURLを `?demo=1` を付けずに開きます。M5Stackの送信先は `http://<PCのIPv4アドレス>:8000/contact` です。

Web画面でゲームを開始してから、M5StackのBボタンで計測を開始し、再度押して終了します。各端末に `SEND OK` が出てからWeb画面の回答を確定します。Aボタンで確定値を再送できます。[実機の設定と試験手順](backend/README.md)

</details>
