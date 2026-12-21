# Net Defense — Hotfix Rebalance y UI v2.1

Documento de especificaciones para aplicar sobre `net-defense/` en la rama `feat/batch-v2`.

## 1. Spyware — Ventana de casteo visible y post-borrado
- Intervalo base para intentar borrar una torre: **40s**.
- Al iniciar el intento de borrado, abre una ventana de casteo de **6s** con alerta visual clara hacia la torre objetivo.
- Durante esos **6s**, **Spyware** permanece visible/descubierto para que todas las torres en rango lo prioricen.
- Si muere durante los **6s**, cancela el borrado y limpia timers/efectos/indicadores huérfanos.
- Si completa el borrado, permanece visible/descubierto durante **1.5s** antes de volver a ocultarse y limpiar su estado de casteo (cancelando ese timer de forma limpia al reiniciar, salir o destruir).

## 2. Scanner — Contadores por instancia y ciclo de vida en SaveManager
- Costo inicial por instancia: **25 CPU**.
- Primer aumento tras **175 usos** de esa instancia; escalado posterior persistente con tope de **2500 CPU** por uso.
- Cada `Scanner` desplegado mantiene su propio contador (`instanceId`), separado del pool global, de modo que colocar uno nuevo inicia en **25 CPU**.
- Persiste los contadores únicamente en el estado de la partida activa (`SaveManager`) y resetea todo al iniciar **Nueva partida** o **Reiniciar** (nunca heredar 700 usos / 500 CPU a una Ronda 1 nueva).

## 3. Net-Codex (pestaña Amenazas / Enemigos)
- Corrige el desborde de la lista/grilla de enemigos dentro del marco del Codex mediante recorte/máscara estricta (`ViewportClip` o contenedor con límites reales) y scroll vertical funcional.

## 4. Habilidades activas en vertical (esquina inferior derecha)
- Cambia el acomodo de las habilidades activas de horizontal a **vertical** en el extremo inferior derecho.
- Evita solapamientos y *double-click*/*ghost-click* con la barra de compra de torres: bloquea/desplaza el *hit-area* de la zona superpuesta y limpia/consume el puntero al abrir o cerrar paneles.

## 5. Menú radial contextual para mejoras de torres
- Al tocar/seleccionar una torre ya desplegada, abre un menú radial compacto alrededor de la torre (*Mejorar*, *Vender*, *Cerrar*, más *Modo/Prioridad* si aplica).
- Convierte coordenadas de mundo/cámara a pantalla respetando *pinch-to-zoom* y paneo, clampa dentro de la zona segura del *viewport* y cierra al panear o tocar fuera.
- Mantiene la compra de torres en la barra inferior con scroll horizontal real.

## 6. Restricciones técnicas
- Mantener archivos modulares (`<280` líneas).
- No inventar mecánicas adicionales fuera de este documento.
- Verificar con `npx tsc --noEmit && npm run build`.
