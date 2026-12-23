#include <M5Unified.h>
#include <WiFi.h>
#include <HTTPClient.h>

// 書き込み前に、端末IDと接続先を実際の環境に合わせる。
const char* DEVICE_ID = "m5-02";  // 2台目は "m5-02" に変更する。
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";  // Set your Wi-Fi password before uploading.
const char* SERVER_URL = "http://YOUR_SERVER_IP:8000/contact";

// 同じ配列番号の接触入力と振動出力が対応する。
// 1系統目: GPIO 26 が接触すると GPIO 17 のモーターが振動する。
// 2系統目: GPIO 2 が接触すると GPIO 16 のモーターが振動する。
// 接触入力は内部プルアップを使い、接触時に各GPIOをGNDへ接続する。
// GPIO 2 は書き込みモードに入るとき LOW または未接続である必要がある。
constexpr int SENSOR_PINS[] = {26, 2};
// U059など、PWM対応の駆動回路を備えた振動ユニットを接続する。
constexpr int VIBRATOR_PINS[] = {16, 17};
// 振動の強さを系統別に設定する（0: 停止、255: 最大）。
// 変更後は再度スケッチを書き込む。小さすぎる値では回転しないことがある。
constexpr int VIBRATOR_STRENGTH[] = {64, 64}; // GPIO17用、GPIO16用
constexpr unsigned int VIBRATOR_PWM_HZ = 10000; // U059の推奨周波数。
constexpr size_t CHANNEL_COUNT = sizeof(SENSOR_PINS) / sizeof(SENSOR_PINS[0]);
static_assert(sizeof(VIBRATOR_PINS) / sizeof(VIBRATOR_PINS[0]) == CHANNEL_COUNT, "Motor count must match sensor count");
static_assert(sizeof(VIBRATOR_STRENGTH) / sizeof(VIBRATOR_STRENGTH[0]) == CHANNEL_COUNT, "PWM count must match sensor count");
static_assert(VIBRATOR_STRENGTH[0] >= 0 && VIBRATOR_STRENGTH[0] <= 255 &&
              VIBRATOR_STRENGTH[1] >= 0 && VIBRATOR_STRENGTH[1] <= 255, "PWM must be between 0 and 255");
constexpr unsigned long DEBOUNCE_MS = 200; // 入力が20 ms安定したら状態を確定する。
constexpr unsigned long VIBRATION_MS = 1000; // 接触ごとの振動時間。
constexpr unsigned long WIFI_RETRY_MS = 5000; // Wi-Fi再接続を試みる間隔。
constexpr unsigned long BATTERY_UPDATE_MS = 10000; // バッテリー残量の取得間隔。

// 確定した接触回数の送信状態。
enum class SendState { None, Pending, Success, Failure };
bool measuring = false;
// 各系統のチャタリング判定と振動時間を独立して管理する。
struct ContactChannel {
  bool rawContact = false;
  bool stableContact = false;
  bool motorOn = false;
  unsigned long rawChangedAt = 0;
  unsigned long motorStartedAt = 0;
};
ContactChannel channels[CHANNEL_COUNT];
bool hasConfirmed = false;
String measurementSession;
String confirmedSession;
bool lastWifiConnected = false;
int batteryLevel = -1; // 取得できない場合は -1。
// 2系統の接触回数を合算し、計測中と確定後の値を別に保持する。
uint32_t currentContactCount = 0;
uint32_t confirmedContactCount = 0;
unsigned long lastWifiRetryAt = 0;
unsigned long lastBatteryUpdateAt = 0;
SendState sendState = SendState::None;

// 計測状態、各入力、回数、送信結果、ボタン操作を表示する。
void updateDisplay(bool wifiConnected) {
  // どちらかのセンサーが接触中は、背景を緑、文字を黒にする。
  const bool anyContact = channels[0].stableContact || channels[1].stableContact;
  const uint16_t background = anyContact ? TFT_GREEN : TFT_BLACK;
  const uint16_t foreground = anyContact ? TFT_BLACK : TFT_WHITE;
  M5.Display.fillScreen(background);
  M5.Display.setTextColor(foreground, background);
  M5.Display.setTextSize(2);
  M5.Display.setCursor(8, 10);
  M5.Display.printf("%s  WiFi: %s\n", DEVICE_ID, wifiConnected ? "ON" : "OFF");
  if (batteryLevel >= 0 && batteryLevel <= 100) {
    M5.Display.printf("Battery: %d%%\n", batteryLevel);
  } else {
    M5.Display.println("Battery: --");
  }
  M5.Display.printf("Mode: %s\n", measuring ? "MEASURING" : "STOPPED");
  M5.Display.printf("Contact: %s / %s\n", channels[0].stableContact ? "ON" : "OFF",
                    channels[1].stableContact ? "ON" : "OFF");
  M5.Display.printf("Current: %lu\n", (unsigned long)currentContactCount);
  if (hasConfirmed) {
    M5.Display.printf("Confirmed: %lu\n", (unsigned long)confirmedContactCount);
  } else {
    M5.Display.println("Confirmed: --");
  }
  const char* label = "NOT SENT";
  if (sendState == SendState::Pending) label = "SENDING";
  if (sendState == SendState::Success) label = "SEND OK";
  if (sendState == SendState::Failure) label = "SEND FAILED";
  M5.Display.printf("%s\n", label);
  M5.Display.println("B: START / FINISH");
  M5.Display.println("A: RESEND");
  M5.Display.setTextSize(1);
  M5.Display.println("Session ID:");
  M5.Display.println(measurementSession.length() ? measurementSession.c_str() : "--");
}

// Obtain the session before starting measurement, never during resend.
bool fetchSession(String& session) {
  if (WiFi.status() != WL_CONNECTED) return false;
  String url = SERVER_URL;
  if (!url.endsWith("/contact")) return false;
  url.remove(url.length() - 8);
  url += "/api/session";
  WiFiClient client;
  HTTPClient http;
  http.setConnectTimeout(1000);
  http.setTimeout(1000);
  if (!http.begin(client, url)) return false;
  int code = http.GET();
  String value = code == 200 ? http.getString() : String();
  http.end();
  value.trim();
  if (value.length() != 36) return false;
  for (unsigned int i = 0; i < value.length(); ++i) {
    char c = value[i];
    bool dash = i == 8 || i == 13 || i == 18 || i == 23;
    if (dash ? c != '-' : !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
  }
  session = value;
  return true;
}

// 端末IDと確定回数を送信し、HTTP 200のみ成功とする。
bool sendConfirmedCount() {
  if (WiFi.status() != WL_CONNECTED || !hasConfirmed || confirmedSession.length() != 36) return false;
  WiFiClient client;
  HTTPClient http;
  http.setConnectTimeout(1000);
  http.setTimeout(1000);
  if (!http.begin(client, SERVER_URL)) return false;
  http.addHeader("Content-Type", "application/json");
  String json = String("{\"device_id\":\"") + DEVICE_ID +
                "\",\"contact_count\":" + String(confirmedContactCount) +
                ",\"session_id\":\"" + confirmedSession + "\"}";
  int code = http.POST(json);
  Serial.printf("HTTP %d\n", code);
  http.end();
  return code == 200;
}

void setup() {
  auto cfg = M5.config();
  M5.begin(cfg);
  Serial.begin(9600);
  // モーターを停止状態にし、各入力の初期状態を読み取る。
  for (size_t i = 0; i < CHANNEL_COUNT; ++i) {
    digitalWrite(VIBRATOR_PINS[i], LOW);
    pinMode(VIBRATOR_PINS[i], OUTPUT);
    analogWrite(VIBRATOR_PINS[i], 0); // PWMを停止状態で初期化する。
    analogWriteResolution(VIBRATOR_PINS[i], 8);
    analogWriteFrequency(VIBRATOR_PINS[i], VIBRATOR_PWM_HZ);
    pinMode(SENSOR_PINS[i], INPUT_PULLUP);
    channels[i].rawContact = digitalRead(SENSOR_PINS[i]) == LOW;
    channels[i].stableContact = channels[i].rawContact;
    channels[i].rawChangedAt = millis();
  }
  // 起動時に残量を取得し、その後は一定間隔で更新する。
  batteryLevel = M5.Power.getBatteryLevel();
  lastBatteryUpdateAt = millis();
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  lastWifiRetryAt = millis();
  updateDisplay(false);
}

void loop() {
  M5.update();
  unsigned long now = millis();
  bool redraw = false;

  // 系統ごとに入力を安定化し、接触時だけ回数を増やす。
  bool anyMotorOn = false;
  for (size_t i = 0; i < CHANNEL_COUNT; ++i) {
    ContactChannel& channel = channels[i];
    bool reading = digitalRead(SENSOR_PINS[i]) == LOW;
    if (reading != channel.rawContact) {
      channel.rawContact = reading;
      channel.rawChangedAt = now;
    }
    if (channel.rawContact != channel.stableContact && now - channel.rawChangedAt >= DEBOUNCE_MS) {
      channel.stableContact = channel.rawContact;
      redraw = true;
      if (channel.stableContact && measuring) {
        ++currentContactCount;
        analogWrite(VIBRATOR_PINS[i], VIBRATOR_STRENGTH[i]);
        channel.motorOn = true;
        channel.motorStartedAt = now; // 振動中に再接触した場合は、その時点から1秒間振動する。
      }
    }
    if (channel.motorOn && now - channel.motorStartedAt >= VIBRATION_MS) {
      analogWrite(VIBRATOR_PINS[i], 0);
      channel.motorOn = false;
    }
    anyMotorOn |= channel.motorOn;
  }

  // Bボタンで計測開始、または計測終了と回数確定を行う。
  if (M5.BtnB.wasPressed()) {
    if (measuring) {
      measuring = false;
      confirmedContactCount = currentContactCount;
      confirmedSession = measurementSession;
      hasConfirmed = true;
      sendState = SendState::Pending;
    } else if (sendState != SendState::Pending) {
      String nextSession;
      if (fetchSession(nextSession)) {
        measurementSession = nextSession;
        confirmedSession = "";
        hasConfirmed = false;
        currentContactCount = 0;
        measuring = true;
        sendState = SendState::None;
      } else {
        sendState = SendState::Failure;
        Serial.println("Cannot start: session unavailable");
      }
    }
    redraw = true;
  }
  // 再送では計測開始時のIDを保持する。リセット後は旧IDが拒否される。
  // Aボタンで確定済みの回数を再送する。
  if (M5.BtnA.wasPressed() && !measuring && hasConfirmed && sendState != SendState::Pending) {
    sendState = SendState::Pending;
    redraw = true;
  }

  // 切断中は一定間隔でWi-Fiの再接続を試みる。
  bool wifiConnected = WiFi.status() == WL_CONNECTED;
  if (!wifiConnected && now - lastWifiRetryAt >= WIFI_RETRY_MS) {
    WiFi.reconnect();
    lastWifiRetryAt = now;
  }
  if (wifiConnected != lastWifiConnected) {
    lastWifiConnected = wifiConnected;
    redraw = true;
  }
  // バッテリー残量が変化した場合のみ、画面を更新する。
  if (now - lastBatteryUpdateAt >= BATTERY_UPDATE_MS) {
    lastBatteryUpdateAt = now;
    int currentBatteryLevel = M5.Power.getBatteryLevel();
    if (currentBatteryLevel != batteryLevel) {
      batteryLevel = currentBatteryLevel;
      redraw = true;
    }
  }
  if (redraw) updateDisplay(wifiConnected);

  // HTTP送信は処理を待たせるため、計測終了後かつ両モーターの停止後に行う。
  if (sendState == SendState::Pending && !anyMotorOn) {
    sendState = sendConfirmedCount() ? SendState::Success : SendState::Failure;
    updateDisplay(WiFi.status() == WL_CONNECTED);
  }
  delay(5);
}
