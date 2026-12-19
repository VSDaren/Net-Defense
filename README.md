# Net Defense

Tower defense de ciberseguridad con estética neón cyber-grid. Eres el arquitecto de defensa de red y debes proteger el **Servidor Central (Core)** de oleadas de tráfico malicioso: enjambres **DDoS**, **troyanos** sigilosos y **ransomware** pesado.

Su rasgo diferenciador es el **mapa expansivo en tiempo real**: al completar cada fase el tablero no se reinicia; la topología de red crece hacia los cuadrantes adyacentes, revelando nuevos nodos construibles y vectores de entrada, mientras las defensas de fases anteriores permanecen activas y conectadas. Lo que construyes en la Fase 1 es la columna vertebral de tu defensa en las fases siguientes.

## Torres

Ninguna torre resuelve todas las amenazas: hay que combinar el triángulo de contramedidas. Cada torre tiene 3 niveles (Tier 1 → 2 → 3).

- **Firewall** — Defensa perimetral y control de enjambres. Alta cadencia, bajo costo, ideal contra oleadas numerosas de DDoS.
- **Sandbox** — Cuarentena, ralentización y detección. Frena y expone amenazas sigilosas como los troyanos.
- **Antivirus** — Análisis heurístico y daño pesado contra amenazas grandes como el ransomware.

## Enemigos

- **DDoS (Botnet Packet Swarm)** — Enjambres rápidos y numerosos que saturan por volumen.
- **Troyano (Stealth / Camouflaged Payload)** — Sigiloso; necesita detección para ser vulnerable.
- **Ransomware (Crypto-Locker Juggernaut)** — Lento, enorme y muy resistente.

## Controles

Diseñado *touch-first* en landscape (1280×800, 16:10), también jugable con ratón:

- **Toque en un nodo libre**: abre el menú radial de construcción con las 3 torres, su costo en Créditos de Red (CR) y la previsualización del rango. Un segundo toque confirma.
- **Toque en una torre construida**: muestra alcance y estadísticas, botón de mejora, selector de prioridad de objetivo (primero / más cercano / mayor amenaza) y desmantelar (reembolsa el 70%).
- **Mapa**: arrastra para desplazar, pellizca o usa los botones del HUD para zoom y centrar el Core.
- **HUD**: pausa, velocidad 1×/2×, lanzar la siguiente oleada anticipadamente (con bono de créditos) y silenciar audio.

## Tecnología

- [Phaser](https://phaser.io/) + TypeScript + [Vite](https://vite.dev/)
- [Capacitor](https://capacitorjs.com/) para empaquetado móvil (Android)
- **Cero assets externos**: todos los gráficos se generan proceduralmente y todo el audio se sintetiza en tiempo real con Web Audio API.

El diseño completo está en [GDD.md](GDD.md).

## Cómo correrlo

Requiere Node.js.

```bash
npm install
npm run dev
```

Abre la URL que imprime Vite (por defecto `http://localhost:5173`).

Para compilar la versión de producción:

```bash
npm run build
npm run preview
```

## Estado

Proyecto en desarrollo activo. La estructura del código vive en `src/` (escenas, entidades, sistemas, UI y configuración); ver la sección de arquitectura del [GDD](GDD.md) para el detalle.
