# NET DEFENSE — Game Design Document (GDD)

> **Versión:** 1.0  
> **Motor y Stack:** Phaser 3 + TypeScript + Vite (`vanilla-ts`)  
> **Resolución Base:** `1280 × 800` (Landscape 16:10, diseño *touch-first*)  
> **Estética y Audio:** Gráficos procedurales estilo Neón Cyber-Grid + Síntesis de audio en tiempo real con Web Audio API (sin assets externos requeridos).

---

## 1. Resumen Ejecutivo

**Net Defense** es un juego de estrategia *Tower Defense* ambientado en ciberseguridad. El jugador actúa como arquitecto de defensa de red protegiendo un **Servidor Central (Core)** frente a oleadas coordinadas de tráfico malicioso (**DDoS**, **Troyanos** y **Ransomware**).

Su rasgo diferenciador es un **mapa expansivo en tiempo real**: al completar cada fase, el tablero **no se reinicia** ni cambia a una pantalla aislada; en su lugar, la topología de red crece dinámicamente hacia los cuadrantes adyacentes, revelando nuevos nodos construibles y nuevos vectores de entrada mientras las defensas desplegadas en fases anteriores permanecen activas y conectadas.

---

## 2. Pilares de Diseño

1. **Legibilidad Táctica Neón:** Cada entidad se distingue al instante por su silueta geométrica, color neón y comportamiento, incluso en pantallas táctiles pequeñas y durante enjambres intensos.
2. **Triángulo de Contramedidas (Piedra-Papel-Tijera de Ciberseguridad):** Ninguna torre resuelve todas las amenazas por sí sola; se requiere combinar filtrado rápido (**Firewall**), detección/cuarentena (**Sandbox**) y daño heurístico pesado (**Antivirus**).
3. **Topología Viva (Expansión Continua):** Las decisiones tempranas importan durante toda la partida. Colocar torres en la Fase 1 define la columna vertebral defensiva cuando el mapa se expande en las Fases 2, 3 y posteriores.
4. **Cero Dependencias de Assets Externos:** Todos los gráficos se generan proceduralmente en Phaser 3 y todo el audio se sintetiza con Web Audio API, garantizando carga instantánea y consistencia estética.

---

## 3. Especificaciones Técnicas, Resolución y Controles Táctiles

### 3.1 Configuración de Pantalla y Escalado
- **Resolución lógica:** `1280 × 800` px (aspecto `16:10`, orientación *landscape* obligatoria).
- **Escalado Phaser 3:**
  - `scale.mode = Phaser.Scale.FIT`
  - `scale.autoCenter = Phaser.Scale.CENTER_BOTH`
  - `input.activePointers = 3` (soporte multitáctil para gestos).
- **CSS / Viewport:** `touch-action: none`, `user-select: none`, prevención de scroll/rebote móvil y detección amigable de orientación vertical invitando a girar el dispositivo.

### 3.2 Ergonomía Táctil (*Touch-First*)
- **Tamaño de celda base:** `64 × 64` px (cuadrícula inicial de `20 × 12` celdas = `1280 × 768` px, dejando `32` px + zonas seguras para HUD ligero o integrando el HUD en los márgenes superior/inferior). Todas las áreas interactivas tienen un mínimo de `48 × 48` px.
- **Interacción principal (Tap-to-Place & Radial Menu):**
  1. **Toque en nodo libre:** abre un **menú radial neón** alrededor de la celda (o barra inferior contextual en bordes) con las 3 torres, costo en **Créditos de Red (`CR`)** y previsualización translúcida del rango en el mapa. Un segundo toque confirma la construcción.
  2. **Toque en torre construida:** muestra su círculo de alcance, estadísticas actuales, botón de **Mejora (Tier 1 → 2 → 3)**, selector de prioridad de objetivo (*Primero*, *Más cercano*, *Mayor amenaza*) y botón de **Desmantelar** (reembolsa `70%` del total invertido).
  3. **Toque fuera / botón cerrar:** cancela cualquier menú abierto sin coste.
- **Navegación en Mapa Expandido:**
  - Arrastre con 1 dedo (*drag-to-pan*) sobre zonas vacías para explorar sectores ampliados.
  - Pellizco (*pinch-to-zoom*) con 2 dedos y botones táctiles dedicados en HUD (`+`, `-`, `Centrar Core`) para accesibilidad con ratón o un solo pulgar.
- **Controles rápidos de HUD:** Pausa, Velocidad (`1×` / `2×`), Lanzar siguiente oleada anticipadamente (con bono de créditos), Silenciar audio y Contador de Fase/Integridad del Core.

---

## 4. Dirección Visual Procedural (Estilo Neón)

### 4.1 Paleta de Colores Cyber-Neón
| Elemento | Color Hex | Uso |
| :--- | :--- | :--- |
| Fondo de red profundo | `#05070D` / `#0A1020` | Lienzo base y grilla sutil (`#12203A`) |
| Core y Firewall | `#00F0FF` (Cian eléctrico) | Rutas seguras, nodos activos, escudo y disparos de Firewall |
| Sandbox y Créditos | `#00FF88` (Verde matriz) | Campos de cuarentena, revelado de sigilo y economía |
| Antivirus y Críticos | `#FF00AA` / `#FFD166` | Láser heurístico, purga de cifrado y mejoras máximas |
| Enemigo DDoS | `#FF5E3A` (Naranja pulso) | Enjambres veloces y ráfagas de saturación |
| Enemigo Troyano | `#B026FF` (Violeta neón) | Unidad camuflada (gris/cian tenue antes de revelarse) |
| Enemigo Ransomware | `#FF1E42` (Carmesí alerta) | Unidad blindada, candados de cifrado y brechas críticas |

### 4.2 Técnicas de Renderizado en Phaser 3
Para mantener **60 FPS** estables incluso con decenas de paquetes DDoS en pantalla:
- **Pre-horneado de texturas en `BootScene`:** Se dibujan las formas vectoriales sobre `Phaser.GameObjects.Graphics` y se convierten en texturas reutilizables mediante `graphics.generateTexture(key, w, h)` para torres, proyectiles y enemigos.
- **Efecto Glow Neón:** Trazado en dos pasadas (halo exterior ancho con `alpha: 0.25–0.35` + trazo interior fino con `alpha: 1.0` y centro blanco `#FFFFFF`) combinado con `Phaser.BlendModes.ADD` en proyectiles, partículas y ondas de impacto.
- **Capa dinámica (`Graphics` por frame):** Reservada exclusivamente para rayos láser continuos del Antivirus, pulsos de paquetes circulando por las rutas activas, anillos de escaneo del Sandbox y la animación de trazado en vivo cuando el mapa se expande.

---

## 5. Diseño de Audio Procedural (Web Audio API)

El juego implementa un módulo `AudioEngine` autónomo sin archivos `.mp3` ni `.wav`, inicializado/reanudado tras el primer gesto del usuario (`pointerdown`).

- **Cadena Master:** `GainNode (MasterVolume)` → `DynamicsCompressorNode` (evita clipping en oleadas DDoS) → `AudioContext.destination`.
- **Catálogo de Síntesis:**
  - **Disparo Firewall:** Oscilador `square` + `triangle` con barrido rápido de frecuencia descendente (`880 Hz → 220 Hz`, `70 ms`) y filtro paso-bajo.
  - **Pulso Sandbox:** Oscilador `sine` modulado en frecuencia (FM ligera) ascendente (`280 Hz → 540 Hz`, `180 ms`) con resonancia media, evocando un escáner de cuarentena.
  - **Haz Antivirus:** Oscilador `sawtooth` suavizado con filtro paso-banda (`620 Hz → 1100 Hz`) y un *chirp* breve de confirmación heurística al fijar objetivo.
  - **Impacto / Eliminación de amenaza:** Ráfaga corta de ruido blanco filtrado + tono descendente proporcional al tamaño de la amenaza.
  - **Bloqueo por Ransomware:** Acorde disonante corto (`square` filtrado en bajas frecuencias) simulando un candado digital cerrándose.
  - **Construcción / Mejora:** Arpegio ascendente rápido de 3 notas limpias (`sine` / `triangle`).
  - **Expansión de Mapa:** Barrido sintético amplio con filtro abierto progresivo (`120 Hz → 1600 Hz`) + pulso subgrave al iluminarse los nuevos sectores.
  - **Brecha en el Core:** Alarma doble de baja frecuencia con envolvente pulsante.

---

## 6. Torres Defensivas

Cada torre cuenta con **3 niveles (Tier 1, Tier 2, Tier 3)**. Las cifras son valores base de diseño sujetos a ajuste en playtesting.

### 6.1 Firewall — *Defensa Perimetral y Control de Enjambres*
- **Rol Táctico:** Primera línea de contención; alta cadencia de disparo, bajo costo y excelente eficiencia contra oleadas numerosas de **DDoS**.
- **Visual Procedural:** Base octogonal cian con anillo protector giratorio y torreta emisora de paquetes de filtrado.
- **Mecánica Especial (*Packet Drop*):** Sus disparos de alta velocidad interceptan paquetes débiles. En **Tier 2+** obtiene **Rebote / Perforación** (cada proyectil puede impactar a 1 enemigo adicional en línea) y en **Tier 3** aplica un breve micro-retroceso al impactar.

| Atributo | Tier 1 | Tier 2 | Tier 3 |
| :--- | :---: | :---: | :---: |
| **Costo (`CR`)** | `70` | `95` | `150` |
| **Alcance (`px`)** | `160` | `185` | `215` |
| **Cadencia (disp/s)** | `3.2` | `4.2` | `5.5` |
| **Daño por impacto** | `14` | `20` | `28` |
| **Extra** | Monobjetivo rápido | Perfora `1` paquete adicional | Perfora `2` + micro-retroceso |

### 6.2 Sandbox — *Cuarentena, Ralentización y Detección*
- **Rol Táctico:** Torre de soporte y control de masas (*Crowd Control*). Indispensable para neutralizar el sigilo de los **Troyanos** y frenar el avance de **Ransomware**.
- **Visual Procedural:** Jaula cúbica/romboidal verde matriz con cuadrícula interior rotatoria y ondas circulares de escaneo que barren su radio de acción.
- **Mecánica Especial (*Containment & Deep Scan*):** No dispara proyectiles individuales; emite pulsos periódicos en todo su radio que:
  1. **Revelan** permanentemente a cualquier **Troyano** camuflado dentro del área.
  2. Aplican el estado **`Sandboxed`** (ralentización de movimiento y reducción de la frecuencia de pulso de cifrado del Ransomware).
  3. En **Tier 3**, aplica una marca de vulnerabilidad (**`+20%` daño recibido** de otras torres mientras esté en cuarentena).

| Atributo | Tier 1 | Tier 2 | Tier 3 |
| :--- | :---: | :---: | :---: |
| **Costo (`CR`)** | `100` | `130` | `190` |
| **Alcance AoE (`px`)** | `145` | `175` | `210` |
| **Frecuencia pulso** | `1 cada 1.2s` | `1 cada 1.0s` | `1 cada 0.85s` |
| **Daño por pulso** | `6` | `10` | `15` |
| **Ralentización** | `30%` (2.0s) | `42%` (2.5s) | `55%` (3.0s) + `+20%` daño recibido |

### 6.3 Antivirus — *Análisis Heurístico y Eliminación de Amenazas Pesadas*
- **Rol Táctico:** Torre de largo alcance y alto daño sostenido/crítico contra objetivos blindados (**Ransomware**) y amenazas ya aisladas.
- **Visual Procedural:** Prisma triangular magenta-dorado con núcleo pulsante y emisor láser de análisis continuo.
- **Mecánica Especial (*Heuristic Lock-On & Purge*):**
  1. **Escalamiento heurístico:** Mientras mantiene el haz continuo sobre el mismo objetivo, su DPS aumenta progresivamente cada segundo (hasta `×2.2` en Tier 3).
  2. **Ejecución sobre marcados:** Inflige `+35%` de daño adicional contra objetivos bajo el efecto `Sandboxed`.
  3. **Purga Activa (Tier 2+):** Cada eliminación o cada `6s` emite un breve pulso limpiador que reduce/elimina el estado de bloqueo cifrado en torres adyacentes causado por Ransomware.

| Atributo | Tier 1 | Tier 2 | Tier 3 |
| :--- | :---: | :---: | :---: |
| **Costo (`CR`)** | `135` | `175` | `250` |
| **Alcance (`px`)** | `230` | `270` | `320` |
| **Daño base (DPS)** | `36` | `54` | `80` |
| **Rampa máx. Lock-On** | `×1.6` | `×1.9` | `×2.2` |
| **Extra** | `+35%` vs `Sandboxed` | Purga cifrado cercano | Doble haz secundario (`50%` DPS) |

---

## 7. Enemigos y Comportamiento de Amenazas

El juego arranca con **100 puntos de Integridad del Core**. Si un enemigo alcanza el Core, inflige daño proporcional a su clase y desaparece.

### 7.1 DDoS (*Botnet Packet Swarm*)
- **Perfil:** Unidad ligera, velocidad alta, aparece en ráfagas densas (8–25 unidades por grupo) para abrumar defensas lentas.
- **Visual Procedural:** Pequeños triángulos afilados naranja-rojo (`#FF5E3A`) con estela de datos parpadeante y ligera vibración de posición.
- **Estadísticas Base (Fase 1):** HP `32` | Velocidad `115 px/s` | Daño al Core `3` | Recompensa `6 CR`.
- **Contramedida clave:** Firewall en esquinas y cuellos de botella, apoyado por ralentización de Sandbox.

### 7.2 Troyano (*Stealth / Camouflaged Payload*)
- **Perfil:** Unidad mediana infiltrada. Avanza **camuflada como tráfico legítimo** (color cian tenue y contorno punteado). Mientras esté camuflada, las torres **Firewall** y **Antivirus** la ignoran porque pasa los filtros básicos.
- **Visual Procedural:** Rombo encapsulado. Al ser escaneado por un **Sandbox** (o al quedar a menos de `180 px` del Core), su disfraz se rompe con un destello violeta neón (`#B026FF`), activa un **impulso breve de velocidad (`+30%` durante `1.5s`)** y queda marcado como objetivo válido para todas las torres.
- **Estadísticas Base (Fase 1–2):** HP `110` | Velocidad `82 px/s` | Daño al Core `10` | Recompensa `18 CR`.
- **Contramedida clave:** Colocar **Sandbox** cubriendo las entradas y bifurcaciones antes de las baterías de daño.

### 7.3 Ransomware (*Crypto-Locker Juggernaut*)
- **Perfil:** Unidad pesada/jefe de oleada. Muy resistente, avanza con paso firme y ataca activamente la infraestructura defensiva.
- **Habilidad Especial (*Encryption Lock*):** Cada `5.5s` (si no está silenciado por un Sandbox Tier 2+), lanza una onda de cifrado a la torre más cercana dentro de `150 px`, bloqueando su funcionamiento durante `2.5s` (se dibuja un icono de candado rojo neón sobre la torre bloqueada). Un **Antivirus Tier 2+** cercano purga ese bloqueo inmediatamente.
- **Visual Procedural:** Hexágono blindado rojo carmesí (`#FF1E42`) con núcleo dorado rotatorio, aura de interferencia y barra de salud segmentada.
- **Estadísticas Base (Fase 2+):** HP `520` | Velocidad `46 px/s` | Daño al Core `25` | Recompensa `55 CR`.
- **Contramedida clave:** Combinación de **Sandbox** (ralentización + vulnerabilidad) y **Antivirus** (daño creciente + purga de candados).

---

## 8. Mecánica Central: Mapa Expansivo en Tiempo Real

### 8.1 Arquitectura del Mundo por Sectores
El tablero se estructura como una matriz extensible de **Sectores de Red** conectados dinámicamente al **Core** (ubicado inicialmente en la zona centro-derecha o central según la fase):

1. **Fase 1 — Sector DMZ (Perímetro Inicial):**
   - Área activa: `20 × 12` celdas (`1280 × 768` px + HUD). Encaja por completo en la pantalla sin necesidad de desplazarse.
   - Topología: `1` Nodo de Entrada (`Vector A`) → ruta sinuosa con 3 curvas tácticas → Core.
   - Amenazas: DDoS y primeros Troyanos en la oleada final de la fase.
2. **Fase 2 — Expansión hacia Intranet (Sector Norte/Oeste):**
   - Al derrotar al último enemigo de la Fase 1, se dispara la secuencia de expansión **en la misma escena**.
   - Se añaden nuevas celdas alrededor del perímetro inicial (`+8` columnas / `+4` filas según la plantilla del sector) y se abre el **`Vector B`**, cuya ruta se conecta a un nodo intermedio de la ruta A o toma una vía paralela hacia el Core.
3. **Fase 3 — Expansión Clúster Cloud & Backups (Sector Este/Sur):**
   - Se habilita un tercer cuadrante con el **`Vector C`**, creando múltiples intersecciones críticas donde las torres de medio mapa ganan valor estratégico al cubrir dos rutas a la vez.
4. **Fase 4+ — Infraestructura Crítica / Modo Infinito:**
   - Expansiones modulares adicionales o activación de **Overclock Nodes** (celdas especiales que otorgan `+15%` cadencia o `+15%` alcance a la torre construida encima) con oleadas escalables infinitas.

### 8.2 Flujo de Transición en Tiempo Real (Sin Cortes)
Cuando termina la última oleada de una fase:
1. **Conservación total:** Todas las torres, mejoras, créditos y puntos de integridad del Core permanecen intactos.
2. **Animación de expansión (`~2.2s`):**
   - La cámara (`cameras.main`) actualiza sus límites (`setBounds`) y realiza un tween suave de zoom-out + centrado para mostrar el nuevo sector recién acoplado.
   - Se ejecuta un efecto sonoro de expansión y el motor dibuja progresivamente las nuevas líneas de circuito neón, enciende las celdas construibles recién desbloqueadas y pulsa el nuevo `Entry Node`.
3. **Bono y Fase de Preparación:** El jugador recibe un bono de reconstrucción (`+80` a `+150 CR`), puede reubicar su atención, construir en el nuevo sector o mejorar torres antiguas, y pulsa **`Iniciar Fase`** cuando esté listo (sin temporizador punitivo en modo estándar).

---

## 9. Progresión de Fases y Economía

- **Créditos iniciales:** `240 CR` (suficiente para 1 Firewall + 1 Sandbox, o 2 Firewalls + ahorro).
- **Bono de oleada anticipada:** Llamar la siguiente oleada antes de que termine el contador otorga entre `+15` y `+35 CR`.

| Fase | Nombre del Sector | Oleadas | Enemigos Introducidos / Foco | Bono Completar Fase |
| :---: | :--- | :---: | :--- | :---: |
| **1** | Perímetro DMZ | 4 | Enjambres DDoS + 1 grupo de Troyanos en Oleada 4 | `+90 CR` + Expansión Sector 2 |
| **2** | Intranet Corporativa | 5 | Doble frente (Vector A + B), Troyanos frecuentes + primer Ransomware | `+130 CR` + Expansión Sector 3 |
| **3** | Clúster Cloud & Backups | 6 | Triple vector simultáneo, oleadas mixtas DDoS + Troyano + doble Ransomware | `+180 CR` + Expansión Sector 4 |
| **4+** | Núcleo Global (Infinito) | ∞ | Escalado exponencial de HP (`×1.18`/oleada) y frecuencia de Ransomware | `+200 CR` cada 5 oleadas |

---

## 10. Arquitectura Propuesta en Phaser 3 + TypeScript

### 10.1 Estructura de Carpetas (`src/`)
```text
src/
├── main.ts                  # Inicialización de Phaser.Game (1280x800, Scale.FIT, WebGL/Canvas)
├── config/
│   ├── constants.ts         # Paleta neón, tamaño de celda (64px), stats de torres y enemigos
│   └── phases.ts            # Definición declarativa de sectores, rutas y oleadas
├── audio/
│   └── AudioEngine.ts       # Sintetizador procedural Web Audio API + limiter + mute
├── map/
│   ├── GridSystem.ts        # Estado de celdas (vacío, ruta, torre, bloqueado, overclock)
│   ├── MapExpander.ts       # Expansión en tiempo real, animación de nodos y recalibración de cámara
│   └── PathManager.ts       # Rutas multi-vector hacia el Core y cálculo de waypoints
├── entities/
│   ├── Tower.ts             # Clase base + variantes (Firewall, Sandbox, Antivirus)
│   ├── Enemy.ts             # Clase base + DDoS, Troyano (sigilo) y Ransomware (cifrado)
│   └── Projectile.ts        # Pool de proyectiles y pulsos visuales
├── systems/
│   ├── WaveManager.ts       # Spawner cronometrado por sub-oleadas y múltiples vectores
│   ├── EconomySystem.ts     # Créditos, costos, mejoras y reembolsos
│   └── TouchCameraController.ts # Drag-to-pan, pinch-to-zoom y selección táctil segura
├── ui/
│   ├── HUD.ts               # Barra superior/inferior, velocidad 1x/2x, fase, HP del Core
│   └── RadialMenu.ts        # Menú táctil contextual de construcción y mejoras
└── scenes/
    ├── BootScene.ts         # Generación procedural de todas las texturas neón
    ├── MenuScene.ts         # Pantalla inicial cyber-grid con botón táctil START
    ├── GameScene.ts         # Loop principal de juego, combate y expansión
    └── GameOverScene.ts     # Resumen de métricas (oleadas, amenazas mitigadas, reintentar)
```

### 10.2 Consideraciones Técnicas de TypeScript en este Proyecto
El `tsconfig.json` generado por Vite utiliza reglas estrictas modernas (`"erasableSyntaxOnly": true` y `"verbatimModuleSyntax": true`). Por ello, la implementación deberá respetar:
- **Sin `enum` tradicionales ni propiedades de parámetro en constructores** (usar `as const` + tipos unión `type TowerType = 'firewall' | 'sandbox' | 'antivirus'`, y declarar campos explícitamente en las clases).
- **Importaciones de tipos explícitas** (`import type { ... } from '...'`).
- **Object Pooling** para proyectiles y enemigos DDoS para evitar pausas de *Garbage Collection* en dispositivos móviles.

---

## 11. Plan de Implementación (Roadmap)

1. **Hito 1 — Base Técnica y Visual Procedural:** Configurar `Phaser.Game` (`1280×800`, `FIT`), `BootScene` con texturas neón pre-generadas, `GridSystem` y ruta inicial de Fase 1.
2. **Hito 2 — Combate Core y Torres/Enemigos:** Implementar `Firewall`, `Sandbox` y `Antivirus` (Tiers 1–3), más `DDoS`, `Troyano` (sigilo + revelado) y `Ransomware` (bloqueo de torres).
3. **Hito 3 — Audio y UX Táctil:** Integrar `AudioEngine` (Web Audio API), `RadialMenu` táctil, HUD responsivo y `TouchCameraController`.
4. **Hito 4 — Mapa Expansivo y Balanceo:** Construir `MapExpander` con animaciones en tiempo real entre Fases 1–4+, ajustar economía/curva de dificultad y validar `npm run build`.
