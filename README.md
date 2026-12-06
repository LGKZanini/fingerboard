# Dinamômetro de Escalada BLE (300 kg)

Firmware e documentação do dinamômetro de escalada Bluetooth Low Energy baseado em **ESP32-C3 SuperMini**, módulo **HX711** (célula de carga 300 kg) e bateria **LiPo + TP4056**.

Consulte o guia interativo completo de montagem, esquema elétrico e cotas em [blueprint_dinamometro_300kg.html](blueprint_dinamometro_300kg.html).

## Estrutura do Projeto

```text
.
├── blueprint_dinamometro_300kg.html   # Blueprint interativo (montagem, esquema, 3D)
├── include/
│   └── config.h                       # Pinos, constantes BLE, calibração e sleep
├── src/
│   └── main.cpp                       # Firmware ESP32-C3 (HX711 + NimBLE + Deep Sleep)
├── platformio.ini                     # Configuração PlatformIO (ESP32-C3 SuperMini)
├── .gitignore
└── README.md
```

## Pinagem (ESP32-C3 SuperMini — Fileira Direita)

| Origem | ESP32-C3 | Função |
| --- | --- | --- |
| TP4056 `OUT+` | `5V` | Alimentação direta da bateria (somente na Etapa 2) |
| Terra comum | `GND` | `OUT-` + HX711 `GND` + Botão |
| HX711 `VCC` | `3V3` | Alimentação lógica 3,3 V |
| HX711 `DT` | `GPIO4` | Dados 24-bit |
| HX711 `SCK` | `GPIO3` | Clock + `RTC hold HIGH` no Deep Sleep |
| Botão frontal | `GPIO1` | Wake do Deep Sleep + Tara (`INPUT_PULLUP`) |

> **Regra de ouro:** finalize e valide 100% do firmware e da calibração via USB-C **antes** de soldar a bateria LiPo. Após soldar o TP4056 no pino `5V`, carregue somente pelo USB-C do TP4056.

## Como Compilar e Gravar (PlatformIO)

```bash
# Compilar
pio run

# Gravar via USB-C e abrir monitor serial
pio run --target upload && pio device monitor
```

## Calibração via Serial (115200 baud)

1. Sem peso na célula, envie `t` para aplicar a tara.
2. Pendure um peso conhecido (ex.: **10 kg**) e envie `c10`.
3. O fator de calibração é salvo automaticamente na NVS (`Preferences`).
4. Comandos disponíveis: `c<kg>` (calibrar), `t` (tara), `r` (ler peso), `z` (entrar em Deep Sleep), `h` (ajuda).
