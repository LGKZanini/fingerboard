#include <Arduino.h>
#include <HX711.h>
#include <NimBLEDevice.h>
#include <Preferences.h>
#include <driver/gpio.h>
#include <esp_sleep.h>

#include "config.h"

// =============================================================================
// Estado Global
// =============================================================================
HX711 scale;
Preferences prefs;

NimBLEServer* pServer = nullptr;
NimBLECharacteristic* pDataChar = nullptr;
NimBLECharacteristic* pCtrlChar = nullptr;

bool bleConnected = false;
bool streamingEnabled = false;
float calibrationFactor = DEFAULT_CALIBRATION_FACTOR;

uint32_t lastActivityMs = 0;
uint32_t lastSampleMs = 0;
uint32_t measurementStartUs = 0;

// Estado do botão
bool btnPrevState = HIGH;
uint32_t btnPressStartMs = 0;
bool btnLongPressHandled = false;

// =============================================================================
// Protótipos
// =============================================================================
void loadCalibration();
void saveCalibration(float factor);
void performTare();
void enterDeepSleep();
void handleSerialCommands();
void handleButton();
void setupBLE();
void sendForceSample(float kg, uint32_t timestampUs);

// =============================================================================
// Callbacks BLE
// =============================================================================
class ServerCallbacks : public NimBLEServerCallbacks {
  void onConnect(NimBLEServer* server) override {
    bleConnected = true;
    lastActivityMs = millis();
    Serial.println("[BLE] Cliente conectado");
  }

  void onDisconnect(NimBLEServer* server) override {
    bleConnected = false;
    streamingEnabled = false;
    lastActivityMs = millis();
    Serial.println("[BLE] Cliente desconectado, reiniciando advertising");
    NimBLEDevice::startAdvertising();
  }
};

class ControlCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* characteristic) override {
    std::string value = characteristic->getValue();
    if (value.empty()) return;

    lastActivityMs = millis();
    uint8_t cmd = static_cast<uint8_t>(value[0]);

    switch (cmd) {
      case 0x64:  // Tare
        performTare();
        break;
      case 0x65:  // Start weight measurement
        streamingEnabled = true;
        measurementStartUs = micros();
        Serial.println("[BLE] Streaming iniciado");
        break;
      case 0x66:  // Stop weight measurement
        streamingEnabled = false;
        Serial.println("[BLE] Streaming parado");
        break;
      case 0x6E:  // Shutdown / Sleep
        enterDeepSleep();
        break;
      default:
        Serial.printf("[BLE] Comando desconhecido: 0x%02X\n", cmd);
        break;
    }
  }
};

// =============================================================================
// Setup & Loop
// =============================================================================
void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n=== Dinamometro BLE 300 kg (ESP32-C3 + HX711) ===");

  // Libera hold do GPIO3 caso esteja acordando do Deep Sleep
  gpio_hold_dis(PIN_HX711_SCK);
  gpio_deep_sleep_hold_dis();

  pinMode(PIN_BTN_WAKE, INPUT_PULLUP);

  // Inicializa HX711
  scale.begin(PIN_HX711_DT, PIN_HX711_SCK);
  loadCalibration();
  scale.set_scale(calibrationFactor);

  if (scale.wait_ready_timeout(1000)) {
    performTare();
  } else {
    Serial.println("[HX711] Aviso: modulo nao respondeu na inicializacao.");
  }

  setupBLE();
  lastActivityMs = millis();

  Serial.println("Comandos Serial: 'c10' (calibrar 10 kg), 't' (tara), 'z' (sleep), 'h' (ajuda)");
}

void loop() {
  uint32_t now = millis();

  handleSerialCommands();
  handleButton();

  if (bleConnected && streamingEnabled && (now - lastSampleMs >= SAMPLE_INTERVAL_MS)) {
    lastSampleMs = now;
    if (scale.is_ready()) {
      float kg = scale.get_units(1);
      uint32_t ts = micros() - measurementStartUs;
      sendForceSample(kg, ts);
      lastActivityMs = now;
    }
  }

  if (!bleConnected && (now - lastActivityMs >= INACTIVITY_SLEEP_MS)) {
    Serial.println("[PWR] Inatividade atingida, entrando em Deep Sleep...");
    enterDeepSleep();
  }

  delay(5);
}

// =============================================================================
// Funções Auxiliares
// =============================================================================
void loadCalibration() {
  prefs.begin(NVS_NAMESPACE, true);
  calibrationFactor = prefs.getFloat("cal_factor", DEFAULT_CALIBRATION_FACTOR);
  prefs.end();
  Serial.printf("[CAL] Fator carregado: %.2f\n", calibrationFactor);
}

void saveCalibration(float factor) {
  calibrationFactor = factor;
  prefs.begin(NVS_NAMESPACE, false);
  prefs.putFloat("cal_factor", calibrationFactor);
  prefs.end();
  scale.set_scale(calibrationFactor);
  Serial.printf("[CAL] Fator salvo: %.2f\n", calibrationFactor);
}

void performTare() {
  if (scale.wait_ready_timeout(500)) {
    scale.tare(10);
    Serial.println("[HX711] Tara aplicada.");
  } else {
    Serial.println("[HX711] Falha na tara (HX711 nao pronto).");
  }
}

void enterDeepSleep() {
  Serial.println("[PWR] Preparando Deep Sleep (SCK=HIGH, Wake=GPIO1)...");
  Serial.flush();

  // Mantem SCK em HIGH para colocar o HX711 em Power-Down (< 1 uA)
  pinMode(PIN_HX711_SCK, OUTPUT);
  digitalWrite(PIN_HX711_SCK, HIGH);
  gpio_hold_en(PIN_HX711_SCK);
  gpio_deep_sleep_hold_en();

  // Configura wake no GPIO1 (ativo LOW)
  esp_deep_sleep_enable_gpio_wakeup(1ULL << PIN_BTN_WAKE, ESP_GPIO_WAKEUP_GPIO_LOW);
  esp_deep_sleep_start();
}

void handleButton() {
  bool state = digitalRead(PIN_BTN_WAKE);
  uint32_t now = millis();

  if (state == LOW && btnPrevState == HIGH) {
    btnPressStartMs = now;
    btnLongPressHandled = false;
  } else if (state == LOW && !btnLongPressHandled) {
    if (now - btnPressStartMs >= BTN_LONG_PRESS_MS) {
      btnLongPressHandled = true;
      enterDeepSleep();
    }
  } else if (state == HIGH && btnPrevState == LOW) {
    if (!btnLongPressHandled && (now - btnPressStartMs >= BTN_DEBOUNCE_MS)) {
      lastActivityMs = now;
      performTare();
    }
  }

  btnPrevState = state;
}

void handleSerialCommands() {
  if (!Serial.available()) return;

  String cmd = Serial.readStringUntil('\n');
  cmd.trim();
  if (cmd.isEmpty()) return;

  lastActivityMs = millis();

  if (cmd == "t" || cmd == "T") {
    performTare();
  } else if (cmd == "z" || cmd == "Z") {
    enterDeepSleep();
  } else if (cmd == "r" || cmd == "R") {
    if (scale.wait_ready_timeout(500)) {
      Serial.printf("[HX711] Leitura: %.2f kg (raw: %ld)\n", scale.get_units(HX711_AVG_SAMPLES), scale.read());
    }
  } else if (cmd.startsWith("c") || cmd.startsWith("C")) {
    float knownKg = cmd.substring(1).toFloat();
    if (knownKg > 0.0f && scale.wait_ready_timeout(1000)) {
      scale.set_scale();
      long raw = scale.get_value(10);
      float newFactor = static_cast<float>(raw) / knownKg;
      saveCalibration(newFactor);
      Serial.printf("[CAL] Calibrado com %.2f kg -> leitura atual: %.2f kg\n",
                    knownKg, scale.get_units(HX711_AVG_SAMPLES));
    } else {
      Serial.println("[CAL] Uso: c10 (para peso conhecido de 10 kg)");
    }
  } else if (cmd == "h" || cmd == "H") {
    Serial.println("Comandos: c<kg> (ex: c10), t (tara), r (ler peso), z (deep sleep)");
  }
}

void setupBLE() {
  NimBLEDevice::init(BLE_DEVICE_NAME);
  NimBLEDevice::setPower(ESP_PWR_LVL_P9);

  pServer = NimBLEDevice::createServer();
  pServer->setCallbacks(new ServerCallbacks());

  NimBLEService* pService = pServer->createService(BLE_SERVICE_UUID);
  pDataChar = pService->createCharacteristic(
      BLE_DATA_CHAR_UUID,
      NIMBLE_PROPERTY::NOTIFY);
  pCtrlChar = pService->createCharacteristic(
      BLE_CTRL_CHAR_UUID,
      NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR);
  pCtrlChar->setCallbacks(new ControlCallbacks());

  pService->start();

  NimBLEAdvertising* pAdvertising = NimBLEDevice::getAdvertising();
  pAdvertising->addServiceUUID(BLE_SERVICE_UUID);
  pAdvertising->setScanResponse(true);
  pAdvertising->start();

  Serial.printf("[BLE] Advertising iniciado como '%s'\n", BLE_DEVICE_NAME);
}

void sendForceSample(float kg, uint32_t timestampUs) {
  if (!pDataChar) return;

  // Frame: [0x01 (weight), len=8, float kg (4B), uint32_t timestampUs (4B)]
  uint8_t payload[10];
  payload[0] = 0x01;
  payload[1] = 8;
  memcpy(&payload[2], &kg, sizeof(float));
  memcpy(&payload[6], &timestampUs, sizeof(uint32_t));

  pDataChar->setValue(payload, sizeof(payload));
  pDataChar->notify();
}
