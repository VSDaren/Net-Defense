# Net Defense — Especificación de Batch Update (Diseño, Mecánicas, Mapa y Rediseño Visual)

> **Alcance:** Trabajar exclusivamente dentro de `net-defense/`. Implementar únicamente los cambios nuevos y rediseños descritos en este documento, manteniendo intactas las mecánicas existentes que no se mencionen. Respetar el límite estricto de **<280 líneas por archivo** (modularizar donde corresponda).

---

## 1. Arquitectura de Daño y Estados (Glosario Técnico)

Para evitar errores matemáticos o inmunidades accidentales, separar estrictamente los multiplicadores en el pipeline de daño:
* **Reducción de Daño (*Outgoing* / Debuff de torre):** Recorta el daño que sale de la torre (ej. *Infestado*, *Purga*).
* **Mitigación de Daño (*Incoming* / Defensa de enemigo):** Recorta el daño que recibe el objetivo (ej. *Empaquetado Corrupto*, *Escudo de Tránsito*).
* **Vulnerabilidad (*Incoming* / Amplificador):** Aumenta el daño recibido (ej. *Fragilidad Mítica*).
* **Orden de precedencia recomendado:**
  $$\text{Daño Final} = (\text{Daño Base} \times \text{Mult. Salida}) \times (1 - \text{Mitigación}) \times (1 + \text{Vulnerabilidad})$$

---

## 2. Habilidades Activas (Normal vs. Versión Corrupta)

Cuando el jefe **Trojan** aplica el estado **Corrupción** a una habilidad activa aleatoria, esta **se dispara inmediatamente con alcance global** aplicando su variante hostil:

| Habilidad Activa | Efecto Base (Jugador) | Estado Corrupto (Trojan) | Reglas y Duración |
| :--- | :--- | :--- | :--- |
| **Hydra Attack** *(Nueva)* | Despliega un área a elección del jugador. Aplica **Fragilidad Mítica** (+45% daño recibido). *(CD: 120s)* | **Bendición Corrupta** (Global): Enemigos obtienen **+20% velocidad** y **15%/s regeneración de vida**. | Normal: **6s**, no acumulable.<br>Corrupta: **3s**, no acumulable. |
| **Purge Pulse** | *(Sin cambios en base)* | **Purga** (Global): Reduce en **25%** la velocidad de ataque, el daño y el área de ataque (AoE) de todas las torres. | **3s**, no acumulable. |
| **Packet Filter** | *(Sin cambios en base)* | **Empaquetado Corrupto** (Global): Otorga a todos los enemigos un escudo que mitiga el **85%** del daño recibido. | **2s**, no acumulable. |
| **EMP Blackout** | *(Sin cambios en base)* | **Apagón** (Global): Detiene por completo a todas las torres (no pueden atacar ni actuar). | **1.75s**, no acumulable. |
| **Zero-Day Exploit** | *(Sin cambios en base)* | **Amanecer Corrupto** (Global): Enemigos ganan **+15% vel. de movimiento** y **+30% daño directo al Core** por acumulación. Fórmula: `integrityDamage * (1 + 0.30 * stacks)` (ej. 10% $\rightarrow$ 13% con 1 stack, 16% con 2 stacks). | Hasta **2 stacks** (máx. +30% vel. y +60% daño al Core). |
| **Bandwidth Overclock** | *(Sin cambios en base)* | **Saturación de Red** (Global): Enemigos ganan **+25% vel. de movimiento** y **+15% cadencia de ataque/pulso**; torres sufren **-15% alcance/precisión**. | **4s**, no acumulable. |
| **Blackhole Routing** | *(Sin cambios en base)* | **Sumidero Inverso** (Global/Centro): Expulsa y dispersa a los enemigos hacia los carriles otorgándoles **Escudo de Tránsito** (**30% mitigación** de daño mientras dura el efecto). | **3.5s**, no acumulable. |

---

## 3. Enemigos Base (Rediseño y Nuevas Mecánicas)

1. **Common Viruses:**
   * Baja HP, despliegue rápido, sigue la ruta estándar.
2. **DoS pkg:**
   * HP media. Aparece en grupo por todos los carriles.
   * Al llegar al **último tramo (last lane)**, muestra un breve *telegraph* de fractura (`0.6s`) y se divide en unidades **DoS**.
3. **DoS (Unidades divididas):**
   * Menos HP y mayor velocidad que `DoS pkg`.
   * Cada unidad inflige **5% de daño de integridad** al servidor.
   * **Reglas de control:** No pueden volver a dividirse y no deben inflar la economía (botín reducido o nulo).

---

## 4. Jefes: Máquina de Estados por Umbral de HP (Worm y Trojan)

### 4.1 Perfil y Máquina de Estados
* **Ajuste de ritmo:** Aumentar HP base y reducir velocidad de movimiento de los jefes para favorecer la lectura táctica.
* **Estados de casteo:** `IDLE` $\rightarrow$ `TELEGRAPH` $\rightarrow$ `CAST_LOCK` $\rightarrow$ `RECOVERY` $\rightarrow$ `IDLE`.
* **Detención e Invulnerabilidad:** Durante `TELEGRAPH` y `CAST_LOCK`, el jefe congela su movimiento (`vx = 0`), pausa ataques básicos y activa **`invulnerableDuringCast = true`** (bloquea daño directo y *DoTs*) para evitar que un *burst* cruce dos umbrales seguidos y clone el ataque.
* **Control de umbrales:** Usar un `Set<number>` de umbrales consumidos y una cola de **máximo 1 cast pendiente**.
* **Avisos Visuales:** Durante `TELEGRAPH`, mostrar parpadeo de alerta, un banner corto en el HUD (ej. `ALERTA: WORM -> INFESTAR [4 TORRES]`) y efectos visuales en campo alusivos al ataque.

### 4.2 Reglas de Control Obligatorias
* **Ventana de Telegrafía:** `1.2s` a `1.5s` antes de ejecutar el efecto.
* **Cooldown Interno (ICD) / Anti-encadenamiento:**
  * *ICD Global de Jefes:* Mínimo `3.5s` entre casteos de distintos jefes.
  * *ICD Propio:* Mínimo `8.0s` entre casteos del mismo jefe.
* **Requisito de Presencia:**
  * *Worm:* Requiere $\ge 1$ torre activa (si hay menos de 4, afecta las disponibles; si hay 0, cancela sin consumir el umbral).
  * *Trojan:* Requiere $\ge 1$ habilidad activa equipada/disponible (si no hay, ejecuta un pulso *fallback* de presión sin corromper slots vacíos).
* **Limpieza de Estados:** Al morir el jefe, terminar la oleada o reiniciar partida, cancelar todos los *timers*/*tweens* de `TELEGRAPH`/`CAST_LOCK`, desactivar invulnerabilidad y limpiar retículas, líneas de aviso y estados temporales huérfanos.

### 4.3 Definición de Jefes
* **Worm:**
  * **Umbrales de HP:** `75%`, `50%`, `25%` (`TELEGRAPH` `1.2s` $\rightarrow$ `CAST_LOCK` `0.8s`).
  * **Efecto:** Selecciona **4 torres al azar** en el campo y aplica **Infestado**: **-10% daño** y **-5% cadencia de ataque** por acumulación. Acumulable hasta **5 veces**; cada acumulación dura **4s de manera independiente**.
* **Trojan:**
  * **Umbrales de HP:** `70%`, `40%` (`TELEGRAPH` `1.5s` $\rightarrow$ `CAST_LOCK` `1.0s`).
  * **Efecto:** Selecciona **1 habilidad activa al azar** y aplica **Corrupción**, disparándola de inmediato de forma global con su efecto invertido (ver Sección 2).

---

## 5. Spyware (Enemigo Persistente) y Nueva Torre Counter

### 5.1 Spyware (Ya NO es un Boss)
* **Naturaleza:** Enemigo persistente que opera en una capa de **segundo plano (fondo del juego)**.
* **Sigilo:** Mientras está en el fondo, las torres normales **no pueden detectarlo ni atacarlo**, y no puede ser eliminado directamente.
* **Comportamiento:** Analiza continuamente las torres desplegadas y cada **25 segundos** selecciona **1 torre al azar**, muestra una retícula de escaneo (`1.5s` de *telegraph*) y la **elimina** del campo (respetando requisito de presencia: $\ge 1$ torre).

### 5.2 Nueva Torre Counter: Escáner / Reveal (Anti-Spyware)
* **Sin mejoras:** Esta torre **no tiene árbol de upgrades** (nivel único).
* **Activación manual:** El jugador debe seleccionar la torre y gastar **CPU** (moneda in-game) para activar un **escaneo manual** en un **área pequeña-mediana** alrededor de la torre.
* **Efecto:** Si Spyware se encuentra dentro del radio de escaneo, es **expulsado del fondo** (estado *Revelado*), volviéndose visible y atacable por todas las torres en campo hasta ser eliminado o hasta que expire su ventana de exposición.

---

## 6. Torres Defensivas y Resiliencia a Estados Negativos

Preparar el sistema de atributos de torres para soportar resistencia modular a debuffs (pensado para contrarrestar a *Worm* y *Purga*):
1. **Reducción de Efectividad:** Reduce la potencia del debuff recibido (ej. el `-10%` de daño de *Infestado* se reduce a `-5%`).
2. **Reducción de Duración (*Short-TTL*):** Acorta el tiempo de vida de cada stack (ej. de `4s` a `2s`), impidiendo la acumulación prolongada.
3. **ICD de Debuff por Torre:** Ventana breve de protección interna tras recibir un estado negativo para evitar *stunlock* accidental.

---

## 7. Generación de Terreno, Spots y Cámara (Pinch-to-Zoom)

1. **Generación de Mapa sin Colisiones (Fix Crítico):**
   * Refactorizar el generador de terreno para **leer/validar el mapa antes de trazar los carriles (lanes)**, garantizando que **nunca** se genere un *lane* enemigo encima de un *spot* de torre.
2. **Proximidad de Spots:**
   * Reajustar la colocación de los *spots* de torres para que queden **más pegados a los carriles enemigos sin sobreponerse**, optimizando el radio de acción (especialmente para la nueva torre de escaneo de área pequeña-mediana).
3. **Zoom por Pellizco (*Pinch-to-Zoom*):**
   * Implementar soporte multitouch de pellizco (acercar/alejar juntando o separando dos dedos) en la cámara de Phaser 3 / Capacitor.
   * Incluir límites configurables (`minZoom`, `maxZoom`), suavizado (*lerp*) y bloqueo de falsos *taps* sobre torres mientras se realiza el gesto de pellizco.

---

## 8. Rediseño Visual Geométrico, Alta Resolución y Hoja de Contacto

### 8.1 Alta Resolución Global
* **Upscaling Procedural:** Generar todas las texturas procedurales a **mayor resolución base (2x–3x)** con *padding* adecuado para evitar recortes de *glow* o borrosidad al hacer zoom.
* **Texturas Existentes:** Aumentar la resolución general de todas las texturas actuales del proyecto, **incluyendo las de las animaciones existentes al derrotar jefes**.

### 8.2 Receta Geométrica (Construcción por Capas 2D)
Aplicar la regla **70/20/10** (70% silueta base limpia, 20% piezas estructurales/biseles, 10% puntos focales emisivos) con *hitbox* separado del dibujo, basándose fielmente en los bocetos:

* **Worm (Jefe):** Cuerpo segmentado y curvo compuesto por anillos sucesivos (estilo ciempiés/gusano) con contorno oscuro y relleno brillante; cabeza redondeada con **2 antenas largas** hacia adelante y **2 ojos pequeños**; pares de patas geométricas cortas saliendo de los segmentos laterales. Al castear *Infestado*, proyecta hilos de datos pulsantes hacia las 4 torres objetivo.
* **Trojan (Jefe):** Silueta estilizada de **caballo de Troya** geométrico (cuello arqueado, crin marcada, torso y cola definidos) montado sobre una **plataforma plana horizontal con 2 ruedas circulares** con eje central. Al castear *Corrupción*, emite un destello de inyección hacia el HUD y una onda expansiva global.
* **Spyware (Persistente):** Entidad sigilosa en capa de fondo con estética de ojo/lente geométrico translúcido, anillos concéntricos rotatorios y retícula de análisis. Al ser revelado por la torre escáner, su silueta se vuelve sólida y de alto contraste.
* **Hydra Attack (Campo VFX):** Zona circular/poligonal con anillos fracturados y nodos angulares que pulsan en el área elegida (versión normal: *Fragilidad Mítica* en cian/violeta; versión corrupta: barrido global carmesí/magenta de *Bendición Corrupta*).
* **Common Viruses:** Silueta de insecto/bicho oscuro con cabeza circular, cuerpo ovalado compacto y 4–6 patas angulares delgadas.
* **DoS pkg:** Cubo/caja isométrica geométrica con tapa marcada y expresión facial enojada (cejas inclinadas + boca dentada en zigzag).
* **DoS (Dividido):** Pequeño icono de documento/archivo con esquina doblada, cara enojada simplificada y patitas cortas a los lados.

### 8.3 Hoja de Contacto (*Debug Contact Sheet*)
* Crear una vista o escena de depuración accesible (ej. *Contact Sheet* / *Debug Gallery*) que renderice en una cuadrícula limpia **todos los personajes, enemigos base, jefes, torres (incluida la nueva de escaneo) y VFX** a escala real para inspección visual rápida sin necesidad de jugar oleadas completas.

---

## 9. Verificación y Cierre
Al finalizar la implementación dentro de `net-defense/`, ejecutar y reportar estado de:
1. `npx tsc --noEmit`
2. `npm run build`
3. `npx cap sync android`