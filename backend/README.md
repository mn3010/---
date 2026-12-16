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

各M5StackでBを押して開始、再度Bを押して終了し、SEND OKを確認します。両方の確定回数が届いてからWeb画面で回答を確定します。Aは確定値の再送です。同じIDの報告は上書きし、二重加算しません。

- POST /contact: {"device_id":"m5-01","contact_count":5} 。成功時HTTP 200。
- GET /api/status: countは受信済み端末の合計。connectedは設定した全端末の確定値がそろったことを示し、Wi-Fiの現在の接続状態ではありません。received_devicesとexpected_devicesで進捗を確認できます。既存Reactとの互換性のためcontact/button_bはfalse、recordingはtrue、uptime_msは0です。
- POST /api/reset: 全端末の確定値を消去します。ランキングから戻る際に呼ばれます。

## PowerShellでの試験（2台設定）

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:8000/api/reset
Invoke-RestMethod -Method Post -Uri http://localhost:8000/contact -ContentType application/json -Body '{"device_id":"m5-01","contact_count":5}'
Invoke-RestMethod -Method Post -Uri http://localhost:8000/contact -ContentType application/json -Body '{"device_id":"m5-02","contact_count":3}'
Invoke-RestMethod http://localhost:8000/api/status
```

期待値はcount=8、connected=true。同じm5-01を再送しても8のまま。reset後はcount=0、connected=false。

## 制約

ファームウェアにゲームIDがないため、リセット後の前回データ再送を識別できません。リセット後は必ず新しい計測を開始し、前回の確定値をAで再送しないでください。途中で再送する場合は現在のゲームの値のみ送信してください。接続のリアルタイム監視は別途ハートビートが必要です。状態はメモリのみ。旧contact/button_b/uptime_ms送信方式には非対応です。mock_sensor.pyは画面確認専用で、実機通信試験にはJavaを使用してください。
