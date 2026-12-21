# Net Defense

Tower defense 2D de temática de ciberseguridad construido con **TypeScript**, **Vite** y **Phaser 3**, orientado a escritorio y empaquetado móvil (Android / Capacitor).

**Jugable en el navegador:** https://vsdaren.github.io/Net-Defense/

## Requisitos y ejecución local

```bash
npm install
npm run dev
```

Para comprobar tipos y compilar producción:

```bash
npx tsc --noEmit
npm run build
```

## Novedades — Batch v2 (`feat/batch-v2`)

Esta actualización reemplaza el borrador inicial del GDD con el estado actual del proyecto:

* **Generación de terreno y cámara táctil**

  * Generación de rutas/lanes que reserva y respeta los *spots* de torres para evitar solapamientos, manteniendo posiciones cercanas a los carriles.
  * *Pinch-to-zoom* (zoom por pellizco con dos dedos) y paneo con límites, evitando disparos accidentales de selección o colocación durante el gesto.
* **Jefes por umbral de HP**

  * *Worm* y *Trojan* con mayor HP, menor velocidad base y máquina de estados de casteo (`IDLE` -> `TELEGRAPH` -> `CAST\_LOCK` -> `RECOVERY`).
  * Detención total e invulnerabilidad al daño durante la ventana de telegrafía y casteo para evitar encadenamientos/clones por *burst*, con `Set` de umbrales consumidos, cola máxima de 1 cast pendiente, ICD global/por jefe, requisitos de presencia, avisos en HUD y limpieza garantizada de *timers*/*tweens*.
* **Spyware persistente y torre Scanner**

  * *Spyware* opera como amenaza persistente de fondo (no como jefe), entra a partir de la ronda 4 (tras ronda 3), suma 1 cada 2 rondas, reaparece en la siguiente ronda si se elimina antes de tiempo, acumula hasta 5 instancias y con intervalo base de borrado de torres de 40s que baja a 15s al llegar al tope de instancias.
  * Torre **Scanner** (sin mejoras) para exponer a *Spyware* y hacer que las torres en rango lo prioricen; incluye escaneo automático cada 4s con costo de CPU escalonado por instancia (25 CPU inicial -> 150 tras 175 escaneos -> escalada cada 50 escaneos con tope de 2500 CPU por uso; el contador es independiente por torre y se limpia en Nueva partida / Reiniciar).
* **Activas, estados corruptos y contramedidas**

  * *Hydra Attack* (Fragilidad Mítica) y 7 variantes corruptas (*Bendición Corrupta*, *Purga*, *Empaquetado Corrupto*, *Apagón*, *Amanecer Corrupto*, *Bandwidth Overclock* corrupto y *Blackhole Routing* corrupto).
  * Base de resiliencia defensiva (reducción de daño de salida vs. mitigación de entrada, recorte de duración/anti-stacks e ICD).
* **Sprites procedurales en alta resolución y UI**

  * Rediseño geométrico procedural basado en bocetos (*Worm*, *Trojan*, *Spyware*, *Hydra*, *Common Viruses*, *DoS pkg* / *DoS*) con mayor resolución base, *padding* y animaciones de derrota de jefes más nítidas.
  * Vista de **Hoja de Contacto** (*Contact Sheet* / `F9`) para inspección visual.
  * Ajustes de UI en pausa (incluyendo **Guardar y salir al menú**), **Ciber-Arsenal** con *scroll* horizontal real y barra de compra de torres optimizada (con persistencia en `SaveManager`).

## Hotfix v2.1 — Rebalance y UI

* **Spyware**: intervalo base de 40s, ventana de casteo visible de 6s con alerta (cancelable si muere durante la ventana) y 1.5s visible tras borrar una torre antes de ocultarse.
* **Scanner**: costo inicial de 25 CPU, primer escalón tras 175 usos (tope 2500 CPU) y contador independiente por instancia.
* **UI**: scroll vertical con clipping en la pestaña Amenazas del Net-Codex, habilidades activas en columna vertical inferior derecha y menú radial contextual solo para mejoras/venta de torres (la compra sigue en la barra horizontal).
* **Fix de clicks**: el consumo de input de UI se asocia al `downTime` exacto de cada pulsación, para que cerrar paneles no deje muertos los clicks posteriores en los spots.

## Documentación de referencia

* Especificación técnica del lote: `docs/batch-update-v2.md`
* Hotfix v2.1: `docs/hotfix_rebalance_ui_v2.1.md`
* Documento de diseño original (referencia histórica): `GDD.md`

\---

## 

