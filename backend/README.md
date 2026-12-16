# M5Stack 確定回数連携

信頼できるローカルネットワーク専用（認証なし）。Java 11以上。

## 起動

リポジトリのルートで：

```powershell
javac backend/SensorReceiver.java
java -cp backend SensorReceiver
```

既定では m5-01 と m5-02 の両方を待ちます。1台で試験する場合：

```powershell
java -cp backend SensorReceiver m5-01
```

m5-02だけの試験も同様です。M5StackのSSID、パスワード、端末ID、送信先 http://PCのIPv4:8000/contact を実環境に合わせます。Viteは /api を127.0.0.1:8000へプロキシします。

## 計測

各M5StackでBを押して開始、再度Bを押して終了し、SEND OKを確認します。両方の確定回数が届いてからWeb画面で回答を確定します。Aは確定値の再送です。Bで計測開始時にGET /api/sessionで現在のセッションIDを取得します。終了時とAでの再送時はそのIDを保持します。同じセッション・端末・回数の再送は成功扱いとし、異なる回数の再報告と旧セッションの報告はHTTP 409で拒否します。

- POST /contact: {"device_id":"m5-01","contact_count":5,"session_id":"取得したUUID"} 。成功時HTTP 200。
- GET /api/status: countは受信済み端末の合計。connectedは設定した全端末の確定値がそろったことを示し、Wi-Fiの現在の接続状態ではありません。received_devicesとexpected_devicesで進捗を確認できます。既存Reactとの互換性のためcontact/button_bはfalse、recordingはtrue、uptime_msは0です。
- POST /api/reset: 全端末の確定値を消去し、新しいセッションIDを発行します。ランキングから戻る際に呼ばれます。

## PowerShellでの試験（2台設定）

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:8000/api/reset
$s = Invoke-RestMethod http://localhost:8000/api/session
```

注意: JSONは device_id, contact_count, session_id の順序で送信するファームウェアを想定しています。PowerShellで厳密な順序を保証するには以下の文字列を使用してください。

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:8000/contact -ContentType application/json -Body ('{"device_id":"m5-01","contact_count":5,"session_id":"' + $s + '"}')
Invoke-RestMethod -Method Post -Uri http://localhost:8000/contact -ContentType application/json -Body ('{"device_id":"m5-02","contact_count":3,"session_id":"' + $s + '"}')
Invoke-RestMethod http://localhost:8000/api/status
Invoke-RestMethod -Method Post -Uri http://localhost:8000/api/reset
# 次の送信はHTTP 409になること
Invoke-RestMethod -Method Post -Uri http://localhost:8000/contact -ContentType application/json -Body ('{"device_id":"m5-01","contact_count":5,"session_id":"' + $s + '"}')
```

## 制約

新ファームウェア必須。リセット後やサーバー再起動後の旧IDは拒否されます。1ゲームにつき各端末で1回の計測を実施し、両端末の送信後に採点してください。途中でやり直す場合はサーバーをリセットし、両端末で新規計測してください。接続のリアルタイム監視は別途ハートビートが必要です。状態はメモリのみ。旧送信方式には非対応です。mock_sensor.pyは画面確認専用です。
