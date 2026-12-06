#pragma once

#include <Arduino.h>

// =============================================================================
// Pinos — ESP32-C3 SuperMini (100% na fileira direita, conforme blueprint)
// =============================================================================
constexpr gpio_num_t PIN_HX711_DT  = GPIO_NUM_4;  // HX711 DOUT (dados 24-bit)
constexpr gpio_num_t PIN_HX711_SCK = GPIO_NUM_3;  // HX711 PD_SCK (RTC hold HIGH no sleep)
constexpr gpio_num_t PIN_BTN_WAKE  = GPIO_NUM_1;  // Botão frontal: Wake + Tara (ativo LOW, pullup)

// =============================================================================
// Calibração & Leituras (HX711)
// =============================================================================
constexpr float DEFAULT_CALIBRATION_FACTOR = 7000.0f;  // Ajustar com comando Serial `c10`
constexpr uint8_t HX711_AVG_SAMPLES        = 4;
constexpr uint32_t SAMPLE_INTERVAL_MS      = 25;       // ~40 Hz (padrão ou 80 Hz se HX711 modificado)

// =============================================================================
// Botão & Deep Sleep
// =============================================================================
constexpr uint32_t BTN_DEBOUNCE_MS         = 50;
constexpr uint32_t BTN_LONG_PRESS_MS       = 2000;     // Segurar 2s -> Deep Sleep
constexpr uint32_t INACTIVITY_SLEEP_MS     = 300000;   // 5 min sem uso/conexão -> Deep Sleep

// =============================================================================
// BLE (Perfil compatível com Tindeq Progressor / Frez)
// =============================================================================
constexpr const char* BLE_DEVICE_NAME      = "Progressor_300kg";
constexpr const char* BLE_SERVICE_UUID     = "7e4e1701-1ea6-40c9-9dcc-13d34ffead57";
constexpr const char* BLE_DATA_CHAR_UUID   = "7e4e1702-1ea6-40c9-9dcc-13d34ffead57";
constexpr const char* BLE_CTRL_CHAR_UUID   = "7e4e1703-1ea6-40c9-9dcc-13d34ffead57";

// NVS Namespace
constexpr const char* NVS_NAMESPACE        = "dinamometro";
