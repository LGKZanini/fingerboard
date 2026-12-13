#include <Arduino.h>
#include <HX711.h>
#include <NimBLEDevice.h>
#include <Preferences.h>
#include "driver/gpio.h"
#include "esp_sleep.h"

// ============================================================================
// PINAGEM (100% na fileira direita do ESP32-C3 SuperMini · RTC-safe)
// USB-C para cima, fileira direita de cima para baixo:
//   5V | GND | 3V3 | GPIO4 | GPIO3 | GPIO2 (pular) | GPIO1 | GPIO0
// ============================================================================
static constexpr int PIN_HX_DT  = 4;  // HX711 DT (DOUT)
static constexpr int PIN_HX_SCK = 3;  // HX711 SCK (RTC GPIO -> gpio_hold no Deep Sleep)
static constexpr int PIN_BTN    = 1;  // Botão reaproveitado da balança (RTC Wake + Tara/Cal)
static constexpr int PIN_LED    = 8;  // LED azul onboard do ESP32-C3 SuperMini (ativo LOW)

// ============================================================================
// PROTOCOLO BLE TINDEQ PROGRESSOR (compatível com Tindeq, Frez, Dyna e seu App)
// ============================================================================
static constexpr const char* DEVICE_NAME    = "Progressor_300kg";
static constexpr const char* FW_VERSION     = "1.0.0-diy";
static constexpr const char* SERVICE_UUID   = "7e4e1701-1ea6-40c9-9dcc-13d34ffead57";
static constexpr const char* DATA_CHAR_UUID = "7e4e1702-1ea6-40c9-9dcc-13d34ffead57";
static constexpr const char* CTRL_CHAR_UUID = "7e4e1703-1ea6-40c9-9dcc-13d34ffead57";

// Opcodes recebidos no Control Point (Client -> ESP32)
enum CtrlOpcode : uint8_t {
  CMD_TARE_SCALE        = 0x64,  // 100
  CMD_START_WEIGHT_MEAS = 0x65,  // 101
  CMD_STOP_WEIGHT_MEAS  = 0x66,  // 102
  CMD_GET_APP_VERSION   = 0x6B,  // 107
  CMD_SHUTDOWN          = 0x6E,  // 110
  CMD_SAMPLE_BATTERY    = 0x6F   // 111
};

// Tags de resposta enviados no Data Point (ESP32 -> Client)
enum RespTag : uint8_t {
  RES_CMD_RESPONSE = 0x00,
  RES_WEIGHT_MEAS  = 0x01
};

// ============================================================================
// CONFIGURAÇÕES E ESTADO GLOBAL
// ============================================================================
static constexpr float DEFAULT_CALIB_WEIGHT_KG = 10.0f;
static constexpr uint32_t AUTO_SLEEP_IDLE_MS   = 15UL * 60UL * 1000UL; // 15 minutos sem uso
static constexpr uint32_t NOMINAL_BATTERY_MV   = 3900;                 // Estimativa sem divisor ADC

HX711 scale;
Preferences prefs;

NimBLEServer*         pServer   = nullptr;
NimBLECharacteristic* pDataChar = nullptr;
NimBLECharacteristic* pCtrlChar = nullptr;

volatile bool bleConnected      = false;
volatile bool measuring         = false;
volatile bool pendingTare       = false;
volatile bool pendingShutdown   = false;
volatile bool pendingBatteryReq = false;
volatile bool pendingVersionReq = false;

bool     serialStreamEnabled = false;
float    scaleFactor         = -8909.1f; // Calibrado com 10,0 kg (sinal positivo em tração)
uint32_t measStartUs         = 0;
uint32_t lastActivityMs      = 0;

// ============================================================================
// UTILITÁRIOS DE LED E NVS
// ============================================================================
void setLed(bool on) {
  digitalWrite(PIN_LED, on ? LOW : HIGH);  // Ativo LOW no SuperMini
}

void blinkLed(int times, int onMs = 80, int offMs = 80) {
  for (int i = 0; i < times; ++i) {
    setLed(true);
    delay(onMs);
    setLed(false);
    delay(offMs);
  }
}

void saveCalibration(float factor) {
  scaleFactor = factor;
  scale.set_scale(scaleFactor);
  prefs.begin("dyno", false);
  prefs.putFloat("factor", scaleFactor);
  prefs.end();
  Serial.printf("[CAL] Fator salvo na NVS: %.4f\n", scaleFactor);
}

void loadCalibration() {
  prefs.begin("dyno", true);
  scaleFactor = prefs.getFloat("factor", -8909.1f);
  prefs.end();
  scale.set_scale(scaleFactor);
  Serial.printf("[CAL] Fator carregado da NVS: %.4f\n", scaleFactor);
}

// ============================================================================
// DEEP SLEEP REAL (Desliga HX711 + Acorda no Botão GPIO1)
// ============================================================================
void enterDeepSleep() {
  Serial.println("[PWR] Entrando em Deep Sleep (aperte o botão no GPIO1 para acordar)...");
  Serial.flush();

  measuring = false;
  setLed(false);
  blinkLed(3, 120, 80);

  if (NimBLEDevice::isInitialized()) {
    NimBLEDevice::deinit(true);
  }

  // Coloca HX711 em power-down (SCK HIGH > 60 us) e trava o pino durante o Deep Sleep
  scale.power_down();
  digitalWrite(PIN_HX_SCK, HIGH);
  gpio_hold_en(static_cast<gpio_num_t>(PIN_HX_SCK));
  gpio_deep_sleep_hold_en();

  // Aguarda soltar o botão antes de armar o wake por nível LOW
  while (digitalRead(PIN_BTN) == LOW) {
    delay(20);
  }
  delay(80);

  gpio_pullup_en(static_cast<gpio_num_t>(PIN_BTN));
  gpio_pulldown_dis(static_cast<gpio_num_t>(PIN_BTN));
  esp_sleep_enable_gpio_wakeup_on_hp_periph_powerdown(1ULL << PIN_BTN, ESP_GPIO_WAKEUP_GPIO_LOW);
  esp_deep_sleep_start();
}

// ============================================================================
// AÇÕES DA BALANÇA (TARA E CALIBRAÇÃO DE 2 PONTOS)
// ============================================================================
void performTare() {
  Serial.println("[HX711] Tarando (zerando)...");
  if (scale.wait_ready_timeout(500)) {
    scale.tare(10);
    blinkLed(2, 60, 60);
    Serial.println("[HX711] Tara concluída.");
  } else {
    Serial.println("[ERRO] HX711 não respondeu durante a tara!");
  }
  lastActivityMs = millis();
}

void performCalibration(float knownWeightKg) {
  if (knownWeightKg <= 0.01f) {
    Serial.println("[CAL] Peso inválido. Use um valor > 0 (ex.: c10).");
    return;
  }
  if (!scale.wait_ready_timeout(500)) {
    Serial.println("[ERRO] HX711 não encontrado para calibração.");
    return;
  }
  double rawDiff = scale.get_value(15);  // Média de 15 amostras já descontando a tara atual
  if (fabs(rawDiff) < 100.0) {
    Serial.println("[CAL] Sinal muito baixo! Pendure o peso conhecido antes de calibrar.");
    return;
  }
  float newFactor = static_cast<float>(rawDiff / knownWeightKg);
  saveCalibration(newFactor);
  blinkLed(4, 70, 70);
  Serial.printf("[CAL] Calibrado com %.2f kg! Leitura atual: %.2f kg\n",
                knownWeightKg, scale.get_units(5));
  lastActivityMs = millis();
}

// ============================================================================
// ENVIO DE PACOTES BLE (TLV TINDEQ)
// ============================================================================
void sendBatteryResponse() {
  if (!bleConnected || !pDataChar) return;
  uint8_t pkt[6];
  uint32_t mv = NOMINAL_BATTERY_MV;
  pkt[0] = RES_CMD_RESPONSE;
  pkt[1] = 4;
  memcpy(&pkt[2], &mv, sizeof(mv));  // uint32 little-endian
  pDataChar->setValue(pkt, sizeof(pkt));
  pDataChar->notify();
}

void sendVersionResponse() {
  if (!bleConnected || !pDataChar) return;
  size_t len = strlen(FW_VERSION);
  uint8_t pkt[2 + 32];
  if (len > 32) len = 32;
  pkt[0] = RES_CMD_RESPONSE;
  pkt[1] = static_cast<uint8_t>(len);
  memcpy(&pkt[2], FW_VERSION, len);
  pDataChar->setValue(pkt, 2 + len);
  pDataChar->notify();
}

void sendWeightSample(float weightKg, uint32_t elapsedUs) {
  if (!bleConnected || !pDataChar) return;
  uint8_t pkt[10];
  pkt[0] = RES_WEIGHT_MEAS;
  pkt[1] = 8;  // 4 bytes float32 + 4 bytes uint32
  memcpy(&pkt[2], &weightKg, sizeof(float));     // float32 little-endian
  memcpy(&pkt[6], &elapsedUs, sizeof(uint32_t)); // uint32 little-endian (microssegundos)
  pDataChar->setValue(pkt, sizeof(pkt));
  pDataChar->notify();
}

// ============================================================================
// CALLBACKS BLE
// ============================================================================
class DynoServerCallbacks : public NimBLEServerCallbacks {
  void onConnect(NimBLEServer* s, NimBLEConnInfo& connInfo) override {
    bleConnected = true;
    lastActivityMs = millis();
    setLed(true);
    Serial.println("[BLE] Cliente conectado.");
  }

  void onDisconnect(NimBLEServer* s, NimBLEConnInfo& connInfo, int reason) override {
    bleConnected = false;
    measuring = false;
    lastActivityMs = millis();
    setLed(false);
    Serial.println("[BLE] Cliente desconectado. Reiniciando advertising...");
    NimBLEDevice::startAdvertising();
  }
};

class DynoCtrlCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* c, NimBLEConnInfo& connInfo) override {
    std::string val = c->getValue();
    if (val.empty()) return;
    uint8_t opcode = static_cast<uint8_t>(val[0]);
    lastActivityMs = millis();

    switch (opcode) {
      case CMD_TARE_SCALE:
        pendingTare = true;
        break;
      case CMD_START_WEIGHT_MEAS:
        measStartUs = micros();
        measuring = true;
        Serial.println("[BLE] START_WEIGHT_MEAS");
        break;
      case CMD_STOP_WEIGHT_MEAS:
        measuring = false;
        Serial.println("[BLE] STOP_WEIGHT_MEAS");
        break;
      case CMD_GET_APP_VERSION:
        pendingVersionReq = true;
        break;
      case CMD_SAMPLE_BATTERY:
        pendingBatteryReq = true;
        break;
      case CMD_SHUTDOWN:
        pendingShutdown = true;
        break;
      default:
        Serial.printf("[BLE] Opcode desconhecido: 0x%02X\n", opcode);
        break;
    }
  }
};

void setupBLE() {
  NimBLEDevice::init(DEVICE_NAME);
  NimBLEDevice::setPower(9);

  pServer = NimBLEDevice::createServer();
  pServer->setCallbacks(new DynoServerCallbacks());

  NimBLEService* pService = pServer->createService(SERVICE_UUID);
  pDataChar = pService->createCharacteristic(DATA_CHAR_UUID, NIMBLE_PROPERTY::NOTIFY);
  pCtrlChar = pService->createCharacteristic(
      CTRL_CHAR_UUID, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR);
  pCtrlChar->setCallbacks(new DynoCtrlCallbacks());

  pService->start();

  NimBLEAdvertising* pAdv = NimBLEDevice::getAdvertising();
  pAdv->setName(DEVICE_NAME);
  pAdv->addServiceUUID(SERVICE_UUID);
  pAdv->enableScanResponse(true);
  pAdv->start();
  Serial.printf("[BLE] Advertising iniciado como '%s'.\n", DEVICE_NAME);
}

// ============================================================================
// COMANDOS VIA SERIAL MONITOR (FASE 1 · BANCADA USB-C NO MAC)
// ============================================================================
void handleSerialCommands() {
  if (!Serial.available()) return;
  String line = Serial.readStringUntil('\n');
  line.trim();
  if (line.isEmpty()) return;

  lastActivityMs = millis();
  char cmd = tolower(line.charAt(0));

  if (cmd == 't') {
    performTare();
  } else if (cmd == 'c') {
    float kg = DEFAULT_CALIB_WEIGHT_KG;
    if (line.length() > 1) {
      kg = line.substring(1).toFloat();
    }
    performCalibration(kg);
  } else if (cmd == 'i') {
    saveCalibration(-scaleFactor);
    Serial.println("[CAL] Sinal invertido!");
  } else if (cmd == 'p') {
    serialStreamEnabled = !serialStreamEnabled;
    Serial.printf("[DBG] Print contínuo: %s\n", serialStreamEnabled ? "ON" : "OFF");
  } else if (cmd == 's') {
    enterDeepSleep();
  } else {
    Serial.println("Comandos Serial: [t]=Tara | [c10]=Calibrar c/ 10kg | [i]=Inverter sinal | [p]=Print ao vivo | [s]=Deep Sleep");
  }
}

// ============================================================================
// BOTÃO FÍSICO REAPROVEITADO DA BALANÇA (GPIO1)
//   Toque curto (< 1,5s)    -> Tara
//   Segurar 2,5s a 5s       -> Calibra com 10 kg (pendure 10 kg antes!)
//   Segurar > 5s            -> Entra em Deep Sleep
// ============================================================================
void handlePhysicalButton() {
  static bool     wasPressed = false;
  static uint32_t pressStart = 0;

  bool pressed = (digitalRead(PIN_BTN) == LOW);
  if (pressed && !wasPressed) {
    wasPressed = true;
    pressStart = millis();
  } else if (!pressed && wasPressed) {
    uint32_t heldMs = millis() - pressStart;
    wasPressed = false;
    lastActivityMs = millis();

    if (heldMs >= 5000) {
      enterDeepSleep();
    } else if (heldMs >= 2500) {
      Serial.println("[BTN] Segurado 2,5–5s -> Calibrando com 10,0 kg...");
      performCalibration(DEFAULT_CALIB_WEIGHT_KG);
    } else if (heldMs >= 60) {
      Serial.println("[BTN] Toque curto -> Tara");
      performTare();
    }
  }
}

// ============================================================================
// SETUP & LOOP
// ============================================================================
void setup() {
  // Libera trava de Deep Sleep do pino SCK do HX711 antes de inicializar
  gpio_deep_sleep_hold_dis();
  gpio_hold_dis(static_cast<gpio_num_t>(PIN_HX_SCK));

  pinMode(PIN_LED, OUTPUT);
  setLed(false);
  pinMode(PIN_BTN, INPUT_PULLUP);

  Serial.begin(115200);
  delay(800);  // Dá tempo ao USB CDC no macOS
  Serial.println("\n=== Dinamômetro BLE 300 kg (ESP32-C3 + HX711) ===");
  Serial.println("Comandos Serial: [t]=Tara | [c10]=Calibrar 10kg | [i]=Inverter | [p]=Print | [s]=Sleep");

  scale.begin(PIN_HX_DT, PIN_HX_SCK);
  scale.power_up();
  loadCalibration();

  if (scale.wait_ready_timeout(1000)) {
    scale.tare(10);
    Serial.println("[HX711] Pronto e tarado.");
    blinkLed(2, 100, 100);
  } else {
    Serial.println("[AVISO] HX711 não detectado! Verifique DT=GPIO4, SCK=GPIO3, VCC=3V3, GND.");
    blinkLed(5, 50, 50);
  }

  setupBLE();
  lastActivityMs = millis();
}

void loop() {
  handleSerialCommands();
  handlePhysicalButton();

  if (pendingTare) {
    pendingTare = false;
    performTare();
  }
  if (pendingBatteryReq) {
    pendingBatteryReq = false;
    sendBatteryResponse();
  }
  if (pendingVersionReq) {
    pendingVersionReq = false;
    sendVersionResponse();
  }
  if (pendingShutdown) {
    pendingShutdown = false;
    enterDeepSleep();
  }

  // Leitura não-bloqueante do HX711 sempre que nova amostra estiver pronta (10 Hz ou 80 Hz)
  if (scale.is_ready()) {
    long raw = scale.read();
    float weightKg = (scaleFactor != 0.0f) ? ((raw - scale.get_offset()) / scaleFactor) : 0.0f;
    if (measuring && bleConnected) {
      uint32_t elapsedUs = micros() - measStartUs;
      sendWeightSample(weightKg, elapsedUs);
      lastActivityMs = millis();
    }
    if (serialStreamEnabled) {
      static uint32_t lastPrintMs = 0;
      if (millis() - lastPrintMs >= 100) {
        lastPrintMs = millis();
        Serial.printf("Peso: %6.2f kg  (raw=%ld, off=%ld, fator=%.2f)\n",
                      weightKg, raw, scale.get_offset(), scaleFactor);
      }
    }
  }

  // Pisca LED lentamente quando aguardando conexão BLE
  if (!bleConnected) {
    static uint32_t lastBlinkMs = 0;
    if (millis() - lastBlinkMs >= 1500) {
      lastBlinkMs = millis();
      blinkLed(1, 30, 0);
    }
  }

  // Auto Deep Sleep após inatividade desconectado
  if (!bleConnected && (millis() - lastActivityMs > AUTO_SLEEP_IDLE_MS)) {
    enterDeepSleep();
  }

  delay(2);
}
