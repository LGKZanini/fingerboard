# AGENTS.md — FingerBoard / Dinamômetro BLE 300 kg

Guia canônico para qualquer agente ou desenvolvedor que abrir este projeto. **Leia este arquivo inteiro antes de assumir qualquer coisa sobre o repositório, frontend, firmware ou hardware.**

---

## 1. Visão Geral e Onde Fica Cada Coisa

- **Repositório principal (monorepo):** `/Users/luizzanini/Documents/FingerBoard/fingerboard-code` (`git@github.com:LGKZanini/fingerboard.git`)
  - **`apps/web`** (`@fingerboard/web`, Vite + React + TypeScript, porta **`5173`**): Frontend completo **Fingerboard Monitor** (abas *Ao Vivo*, *Treinos* com *Max Pull* e *Repeaters*, *Progresso*, *Backup / Dados* com IndexedDB, **Web Bluetooth real** via `src/lib/bleBridge.ts` e cliente WS via `src/lib/signalClient.ts`).
  - **`apps/gateway`** (`@fingerboard/gateway`, Node + `ws`, porta **`8787`**): Servidor de sinal em `http://127.0.0.1:8787` que recebe frames binários de força (do Simulador **ou** da ponte BLE Real) no path `/ws/source`, aplica filtro + detecção de puxadas (`@fingerboard/dsp`) e faz broadcast para os clientes web em `/ws/client`.
  - **`apps/simulator`** (`@fingerboard/simulator`, Vite, porta **`5174`**): Simulador de força BLE para testes sem hardware.
  - **`packages/protocol`** (`@fingerboard/protocol`): Constantes BLE Tindeq Progressor, codec binário 10 bytes (`0x01`, `0x08`, `float32 LE kg`, `uint32 LE timestampUs`), comandos (`0x64` TARE, `0x65` START, `0x66` STOP, `0x6E` SLEEP) e `WebBluetoothForceSource`.
  - **`packages/dsp`** (`@fingerboard/dsp`): `SignalFilter` e `PullDetector`.
  - **`blueprint_dinamometro_300kg.html`**: Blueprint 3D WebGL + esquema elétrico + mapa 1:1 da perfboard (atualizado com as fotos reais, TP4056 real `OUT- | B- | B+ | OUT+` e cores da célula de carga confirmadas no multímetro).
  - **`docs/gabarito_solda_real.html`**: Gabarito de solda 1:1 da fenolite 5×7 cm (`Cima`/`Baixo`) + ligação fiel à foto do TP4056 USB-C com proteção.
  - **`src/main.cpp` + `platformio.ini`**: Firmware ESP32-C3 SuperMini **ativo, calibrado (`-8909.1f counts/kg` com 10,0 kg) e sincronizado** (Arduino-ESP32 3.x / `espressif32` 9.0.0, **NimBLE-Arduino 2.6.0** com `pAdv->setName("Progressor_300kg")`, `esp_sleep_enable_gpio_wakeup_on_hp_periph_powerdown`, auto-sleep 15 min e debug `raw=` no Serial).
- **Binário PlatformIO instalado localmente:**
  - `/Users/luizzanini/.gemini/antigravity/scratch/climbing-dynamometer/.pio_venv/bin/pio`

---

## 2. Como Rodar o Projeto

### Frontend + Simulador + Gateway (3 serviços)
```bash
cd /Users/luizzanini/Documents/FingerBoard/fingerboard-code
make dev        # ou: npm run dev:all  (web:5173, simulator:5174, gateway:8787)
make stop       # encerra processos nas portas 5173, 5174 e 8787
make restart    # stop + dev
npm test        # Vitest (17 suites, 98 tests)
npm run typecheck
```
- Abrir **http://localhost:5173/** no **Google Chrome** (Web Bluetooth não funciona no Safari).
- No cabeçalho, alternar para **`BLE Real (Progressor_300kg)`** e clicar em **`Conectar`**.

### Compilar e Gravar Firmware (ESP32-C3 SuperMini)
```bash
/Users/luizzanini/.gemini/antigravity/scratch/climbing-dynamometer/.pio_venv/bin/pio run \
  -t upload --upload-port /dev/cu.usbmodem1101 \
  -d /Users/luizzanini/Documents/FingerBoard/fingerboard-code
```
> **Dica ESP32-C3 SuperMini no Mac:** usar hub USB ou cabo USB-A → USB-C de dados; se não aparecer em `/dev/cu.usbmodem*`, apertar `RST` (ou segurar `BOOT`, clicar `RST`, soltar `BOOT`).

---

## 3. Hardware Real Validado (NÃO ASSUMIR PINAGEM GENÉRICA!)

- **Carcaça:** Balança guindaste laranja OCS-L 300 kg em alumínio fundido com célula S-beam (`46×134×14 mm`), parede divisória interna com 2 furos de fábrica e caixa traseira 3×AA (`~56×48×17 mm`).
- **Layout mecânico:** Circuito na **frente** (acima dos 3 botões) + bateria **LiPo 103450 (1800 mAh)** com EVA 1 mm + **TP4056 USB-C com proteção (`DW01A` + `8205A`)** no compartimento **traseiro** 3×AA, passando `OUT+/OUT-` pelo furo redondo de fábrica.
- **TP4056 USB-C real (olhando de cima, USB-C no topo — 4 pads inferiores da esquerda para a direita):**
  - `OUT-` (Preto) → `C04 / B04 (GND)` do ESP32-C3
  - `B-` (Preto) → negativo da LiPo
  - `B+` (Vermelho) → positivo da LiPo
  - `OUT+` (Vermelho) → `C03 (5V)` do ESP32-C3
- **Perfboard fenólica real (`5×7 cm`, Colunas `01–24`, Linhas `A–Q`, cobre só embaixo):**
  - **ESP32-C3 SuperMini** em **`C03–I10`** (USB-C na esquerda; **fileira ativa é a Linha `C` em cima**):
    - `C03` = `5V` (`TP4056 OUT+` apenas na Fase 2)
    - `C04` = `GND` (`TP4056 OUT-` pode entrar em `B04` jumpeado ao `C04`)
    - `C05` = `3.3V`
    - `C06` = `GPIO4` (`HX711 DT`)
    - `C07` = `GPIO3` (`HX711 SCK`, RTC hold no Deep Sleep)
    - `C08` = `GPIO2` (não usado)
    - `C09` = `GPIO1` (botão `TARE` opcional → `GND`)
    - `C10` = `GPIO0` (livre — futuro divisor de tensão `100 kΩ + 100 kΩ` para % de bateria)
  - **Módulo `XFW-HX711` compacto (`24×16 mm`)** em **`D13–I21`**:
    - Lado esquerdo (digital, `Col 13`): `E13 = VCC` (Laranja ← `C05`), `F13 = SCK` (Roxo ← `C07`), `G13 = DT` (Azul ← `C06`), `H13 = GND` (Cinza ← `C04`).
    - Lado direito (célula de carga, `Col 21`) — **CORES CONFIRMADAS NO MULTÍMETRO (`991 Ω` em cada par oposto, `~740 Ω` nos adjacentes):**
      - **`F21 (A+)`** = **Verde**
      - **`G21 (A-)`** = **Branco** *(par `991 Ω` com Verde)*
      - **`H21 (E-)`** = **Vermelho** *(par `991 Ω` com Preto)*
      - **`I21 (E+)`** = **Preto**

- **Protocolo BLE (Tindeq Progressor):**
  - Nome: `Progressor_300kg`
  - Service UUID: `7e4e1701-1ea6-40c9-9dcc-13d34ffead57`
  - Data Point (Notify, 10 bytes): `7e4e1702-1ea6-40c9-9dcc-13d34ffead57`
  - Control Point (Write / Write NR): `7e4e1703-1ea6-40c9-9dcc-13d34ffead57`

---

## 4. Regra de Ouro de Segurança Elétrica

- **NUNCA** conecte o cabo USB-C do Mac no ESP32-C3 depois que a bateria LiPo / TP4056 estiver soldada no pino `5V (C03)`.
- Antes de ligar energia, sempre confirmar com multímetro (continuidade) que **não há curto** entre `5V↔GND` e `3V3↔GND`.
- Isolar o 3º fio amarelo (NTC) da LiPo 103450 com fita isolante/termo-retrátil (se a bateria tiver 3 fios).

---

## 5. Status Atual (O que já foi feito vs. O que falta)

### ✅ Já feito
1. **Arquitetura Web completa + Modo Standalone (Celular / Bluefy / GitHub Pages)** (`apps/web`, `apps/gateway`, `apps/simulator`, `packages/protocol`, `packages/dsp`).
2. **BLE Direto com DSP Local em memória (`apps/web/src/lib/localSignalBus.ts` + `bleBridge.ts` + `signalClient.ts`)**: conecta direto em `Progressor_300kg` via Web Bluetooth (com fallbacks para iOS **Bluefy** em `packages/protocol/src/webBluetooth.ts`), roda `@fingerboard/dsp` no próprio navegador sem precisar do gateway `8787`, mantém Wake Lock opcional e salva tudo no IndexedDB local (com backup Export/Share/Copiar JSON). Deploy estático pronto em `.github/workflows/deploy-pages.yml` (`npm run build:web`).
3. **PlatformIO instalado** (`.pio_venv`) e **firmware ESP32-C3 gravado, validado e calibrado** (`scaleFactor = -8909.1f counts/kg` calibrado com 10,0 kg; USB-C, BLE `Progressor_300kg`, sinal positivo em tração, sincronizado em `src/main.cpp`).
4. **Solda digital ESP32 ↔ HX711 e célula de carga concluídas e validadas** (zero curtos, `991 Ω` em `Preto↔Vermelho` e `Verde↔Branco`, leitura ao vivo cravada em `10.0 kg`).
5. **Blueprint 3D e gabarito de solda atualizados** (`blueprint_dinamometro_300kg.html` e `docs/gabarito_solda_real.html`) com a mecânica real da OCS-L, cores confirmadas no multímetro e pinagem real do **TP4056 USB-C com proteção (`OUT- | B- | B+ | OUT+`)**.

### ⏳ Próximos passos
1. **Fase 2 (Bateria LiPo 103450 1800 mAh + TP4056 USB-C):** desconectar USB do Mac em definitivo, soldar LiPo (`Preto → B-`, `Vermelho → B+`, isolar 3º fio amarelo NTC se houver), acordar proteção via USB-C do TP4056, passar `OUT+ (Vermelho) → C03 (5V)` e `OUT- (Preto) → C04/B04 (GND)` pelo furo de fábrica.
2. *(Opcional)* **Botão físico `TARE` (`SW2`)** entre `C09 (GPIO1)` e `C04 (GND)` antes de fechar a carcaça (enquanto aberta, o botão `RST` do ESP32 acorda normalmente).
3. *(Opcional futuro)* **Medidor de % da bateria:** 2 resistores iguais de `100 kΩ` entre `C03 (5V) — C10 (GPIO0) — C04 (GND)` + habilitar leitura real em `sendBatteryResponse()` (`0x6F`).
4. **Acabamento mecânico:** cortar linhas vazias `L–Q` da perfboard, isolar o verso com EVA 1,5 mm e fechar a carcaça laranja.
