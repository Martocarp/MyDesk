# Pulido definitivo · MyDesk V1

## Intervención

- Rama `translate`. Se usó el árbol de trabajo existente como referencia y se congeló una copia de producción antes de editar. Las modificaciones quedaron locales.
- Se conservaron la arquitectura, la moneda ARS, el idioma persistente, las consultas SQLite, los datos históricos y las reglas comerciales. No se incorporaron dependencias.

## Pantallas

- **Acceso, alta y recuperación.** Se unificaron superficies, tipografía, foco y separación del selector ES/EN. Los formularios existentes mantienen su recorrido y sus mensajes.
- **Navegación.** Menú lateral fijo, estado activo con indicador y área principal con desplazamiento independiente. La navegación vuelve al inicio del contenido y conserva el estado de cada operación según el flujo existente.
- **Inventario, nuevo producto, categorías y combos.** Se alinearon títulos, formularios, grupos, avisos y tarjetas. Las advertencias de combos usan una marca visual y su texto localizado.
- **Ventas, tickets y deudores.** Se aplicó la jerarquía común a paneles, formularios, tablas, importes, estados y comprobantes.
- **Compras y proveedores.** Se reforzó la lectura de tarjetas, estados y controles con las mismas superficies y colores semánticos.
- **Caja e Historial.** Se revisaron importes, tablas, estados, fechas e iconos funcionales. Se conservó la ilustración de la billetera y el alcance independiente de los filtros.
- **Configuración, respaldos y Zona de peligro.** Se unificaron paneles y acciones. La eliminación conserva advertencias, confirmaciones, contraseña, límite de intentos y borrado seguro por perfil.
- **Interacciones.** Transiciones de 150 ms para controles y entrada de pantallas y avisos. Los modales animan entrada y cierre por sus controles. Las confirmaciones que completan una operación se cierran de inmediato. Se respeta movimiento reducido.

## Gráficos y PDF

- Inicio usa una línea recta por tramos para ventas, barras horizontales para comparaciones y área para la evolución de entradas. Las escalas numéricas incluyen cero, admiten valores negativos y mantienen el valor exacto en ARS en el tooltip. Los importes de los ejes usan formato compacto argentino.
- Los nombres largos se abrevian en el eje y se muestran completos al consultar el punto. Las grillas, marcas y gradientes respetan el acento. La animación de datos se desactiva y se agrupan los eventos de redimensionamiento. El PDF conserva la tabla con valores exactos.

## Método

- Windows 11 Pro Education, compilación 10.0.26300. 11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz. 8 procesadores lógicos, 7,4 GiB de RAM física. Electron 45.6.1 y compilaciones locales de producción con DevTools cerrados.
- Perfiles descartables con 1.000 o 10.000 productos y 30.000 ventas ficticias. Se usó el protocolo local de Electron y se ejercitaron filtros, modales, navegación e idiomas. Se muestrearon los procesos reportados por `app.getAppMetrics()` aproximadamente cada segundo. El protocolo de depuración local solo se usó para automatizar y medir el heap del renderer.
- RAM física = suma de conjuntos residentes de los procesos asociados, con posible doble conteo de páginas compartidas. Privada = suma separada de memoria privada informada por Windows. Heap JS = lectura puntual del renderer. Los workers de Node forman parte del proceso principal. La CPU es la suma de las muestras de Electron. Los picos son máximos observados en el muestreo, separados de los picos individuales históricos de Windows.
- Las acciones breves se aproximan con la muestra más cercana si no cae una dentro de su intervalo. Los tiempos incluyen el sondeo de interfaz. Las dos sesiones largas compartieron el equipo durante parte del recorrido. Las diferencias de CPU y latencia se interpretan como observaciones de este entorno, con posible competencia por recursos.

## Rendimiento antes y después

Memoria en MiB. La media se calcula por escenario.

| Escenario | RAM antes | RAM después | Δ MiB | Δ % | Pico antes / después | CPU antes / después | Tiempo antes / después | Observaciones |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Inicio hasta acceso | 118,8 | 252,7 | 133,9 | 112,7 | 118,8 / 412,2 | 0,00 / 4,89 % | 1.249 / 1.987 ms | Proceso nuevo hasta que el formulario responde. |
| Login | 433,2 | 527,4 | 94,2 | 21,7 | 433,2 / 590,0 | 9,13 / 13,73 % | 1.095 / 2.462 ms | Contraseña válida hasta que aparece el espacio de trabajo. |
| Dashboard cargado | 494,3 | 522,5 | 28,2 | 5,7 | 518,9 / 552,3 | 10,11 / 15,22 % | 1.765 / 1.993 ms | Primera consulta y renderizado de los indicadores. |
| Reposo de 5 min | 373,5 | 287,6 | -86,0 | -23,0 | 589,4 / 542,4 | 0,09 / 0,13 % | 300.009 / 300.019 ms | Inicio visible sin interacción durante cinco minutos. |
| Inventario con 1.000 productos | 457,2 | 557,6 | 100,4 | 22,0 | 457,2 / 557,6 | 1,54 / 5,07 % | 130 / 207 ms | Primera página de Inventario en una base de 1.000 productos. |
| Inventario con 10.000 productos | 485,7 | 570,9 | 85,2 | 17,5 | 485,7 / 573,7 | 1,69 / 3,67 % | 130 / 135 ms | Primera página en una base de 10.000 productos. |
| Historial con 30.000 ventas | 501,9 | 584,3 | 82,4 | 16,4 | 501,9 / 589,1 | 2,52 / 4,87 % | 255 / 449 ms | Primera consulta paginada con 30.000 ventas. |
| Creación de venta | 506,7 | 586,6 | 79,9 | 15,8 | 507,2 / 588,6 | 1,02 / 2,50 % | 72 / 160 ms | Venta de una unidad a cuenta desde el borrador. |
| Cambio de dos filtros de Inicio | 542,6 | 623,5 | 80,8 | 14,9 | 548,2 / 650,0 | 8,86 / 10,67 % | 2.270 / 4.042 ms | Cambio a últimos siete días y regreso al mes actual. |
| Doce aperturas y cierres de modal | 562,3 | 648,3 | 86,0 | 15,3 | 562,6 / 664,2 | 3,85 / 6,37 % | 2.312 / 4.338 ms | Advertencia de Zona de peligro abierta y cerrada por sus controles. |
| Navegación por ocho secciones | 576,6 | 584,3 | 7,7 | 1,3 | 580,3 / 599,3 | 4,33 / 10,20 % | 2.115 / 2.411 ms | Ocho vistas desde el menú lateral. |
| Diez cambios de idioma | 585,8 | 595,6 | 9,9 | 1,7 | 585,8 / 595,8 | 2,11 / 2,84 % | 355 / 199 ms | Cinco cambios a inglés y cinco a español. |
| Sesión de 30 min | 270,6 | 418,1 | 147,5 | 54,5 | 421,7 / 608,6 | 2,81 / 3,77 % | 1.800.008 / 1.800.003 ms | Navegación, filtros, modales e idioma repetidos. |
| Reapertura hasta acceso | 108,9 | 68,7 | -40,1 | -36,9 | 108,9 / 68,7 | 0,00 / 0,00 % | 993 / 924 ms | Proceso nuevo con el mismo perfil después de la sesión continua. |

## Memoria por tipo de proceso

Pares antes / después en MiB. El heap no se suma a la memoria del proceso.

| Escenario | Principal | Renderer | GPU | Auxiliares | Privada total | Heap JS final | Muestras |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Inicio hasta acceso | 118,8 / 111,2 | 0,0 / 44,7 | 0,0 / 59,5 | 0,0 / 37,3 | 28,8 / 92,0 | 1,9 / 1,9 | 1 / 2 |
| Login | 149,5 / 197,8 | 68,8 / 94,8 | 157,0 / 160,2 | 57,8 / 74,5 | 354,0 / 357,6 | 2,4 / 2,4 | 1 / 2 |
| Dashboard cargado | 184,5 / 173,1 | 91,6 / 107,0 | 160,3 / 168,0 | 57,9 / 74,5 | 290,1 / 292,1 | 9,2 / 10,8 | 4 / 3 |
| Reposo de 5 min | 114,1 / 97,9 | 107,4 / 84,6 | 104,1 / 72,2 | 47,9 / 32,8 | 276,9 / 286,7 | 9,3 / 9,8 | 297 / 296 |
| Inventario con 1.000 productos | 161,7 / 181,5 | 105,4 / 130,0 | 139,6 / 170,9 | 50,5 / 75,2 | 310,2 / 327,8 | 12,6 / 11,8 | 2 / 1 |
| Inventario con 10.000 productos | 169,6 / 190,5 | 118,4 / 130,1 | 147,2 / 174,4 | 50,5 / 75,9 | 326,7 / 338,2 | 12,6 / 11,7 | 2 / 2 |
| Historial con 30.000 ventas | 170,8 / 193,3 | 124,9 / 134,7 | 155,7 / 180,1 | 50,5 / 76,0 | 342,1 / 351,0 | 13,3 / 12,4 | 2 / 2 |
| Creación de venta | 172,0 / 192,7 | 128,6 / 136,8 | 155,5 / 181,1 | 50,7 / 76,0 | 346,6 / 353,5 | 13,9 / 12,9 | 2 / 2 |
| Cambio de dos filtros de Inicio | 192,8 / 209,8 | 149,9 / 160,3 | 149,3 / 177,3 | 50,7 / 76,1 | 382,6 / 390,7 | 9,0 / 9,5 | 4 / 6 |
| Doce aperturas y cierres de modal | 196,6 / 216,1 | 161,5 / 178,5 | 153,4 / 181,9 | 50,7 / 71,6 | 399,4 / 428,2 | 12,3 / 13,0 | 4 / 6 |
| Navegación por ocho secciones | 204,9 / 217,0 | 166,3 / 167,1 | 154,7 / 150,6 | 50,7 / 49,6 | 413,7 / 437,0 | 19,0 / 19,8 | 4 / 4 |
| Diez cambios de idioma | 206,0 / 218,7 | 174,4 / 174,6 | 154,7 / 152,8 | 50,7 / 49,6 | 423,0 / 448,3 | 19,5 / 20,3 | 2 / 2 |
| Sesión de 30 min | 97,7 / 104,5 | 113,8 / 265,0 | 54,6 / 25,3 | 4,6 / 23,3 | 394,8 / 519,9 | 9,0 / 100,6 | 1771 / 1774 |
| Reapertura hasta acceso | 108,9 / 68,7 | 0,0 / 0,0 | 0,0 / 0,0 | 0,0 / 0,0 | 29,7 / 29,4 | 2,0 / 2,0 | 1 / 1 |

## Repetición de latencias con una sola instancia

Se repitieron las acciones principales en perfiles nuevos, lanzando las dos compilaciones por separado tras las sesiones largas.

| Escenario | Antes (ms) | Después (ms) | Δ (ms) |
| --- | --- | --- | --- |
| Inicio y acceso | 767 | 640 | -127 |
| Login | 816 | 703 | -113 |
| Dashboard | 863 | 900 | 37 |
| Inventario 10000 | 167 | 211 | 44 |
| Historial 30000 | 374 | 478 | 104 |
| Crear venta | 139 | 153 | 14 |
| Filtros y gráficos | 3.154 | 3.099 | -55 |
| Modales | 2.344 | 4.566 | 2.222 |

## Estabilidad y recursos

- Las sesiones completaron 105 y 105 ciclos en los 30 minutos de cada build. Chromium registró cero excepciones no controladas en esos recorridos.
- El heap JS muestreado osciló entre 8,0 y 14,8 MiB antes, y entre 22,2 y 100,7 MiB después. Los promedios de las primeras y últimas cinco muestras fueron 8,5 → 9,7 MiB y 39,0 → 82,7 MiB respectivamente. El patrón se evalúa con los mínimos, la estabilización y la presencia de caídas de heap por recolección.
- Se revisaron limpiezas de efectos, suscripciones al idioma, gráficos desmontados y el temporizador de cierre de modales. Los workers, adjuntos y generación de PDF conservaron su ciclo de vida. El consumo debe leerse junto a la latencia y estabilidad de los perfiles descartables, con los límites de un solo equipo y 30 minutos por versión.
- Los tiempos de los modales incluyen el cierre visible de hasta 150 ms cuando la ventana tiene el foco. Las demoras de autenticación y cambios de período se midieron de extremo a extremo, incluidas las consultas y la carga de Chromium.
- El pico de la sesión pulida equivale al 8,0 % de la RAM instalada, usando la suma de conjuntos residentes. El consumo observado resulta razonable para este equipo y volumen de datos. Esta medición abarca un solo equipo y una sesión por compilación.

## Verificación y límites

- 59 pruebas de regresión, lint y build aprobados. Verificación de interfaz en español e inglés, sidebar, gráficos, formularios, modales, acentos y movimiento reducido.
- Ventanas de 1024 × 768, 1280 × 720, 1366 × 768, 1600 × 900 y 1920 × 1080. También se comprobó 660 × 520 y una relación de píxeles de 1,25 por emulación de Chromium.
- Se revisó la ausencia de emojis de sistema en las fuentes de ejecución, catálogos, tickets y plantillas de PDF. Se mantuvieron la billetera de Caja y los iconos funcionales.
- qpdf verificó cuatro exportaciones de Inicio y Compras, una por tipo en cada idioma. La validación visual incluyó tooltips en ES/EN, un valor negativo con referencia en cero y un período sin operaciones.
- Se volvió a probar la eliminación con perfiles descartables. Los archivos de respaldo externos y el negocio real quedaron fuera del alcance de la operación de prueba.
- Se mantiene la advertencia de Vite por el bloque principal de aproximadamente 558 kB minificados. La escala física de Windows se aproximó por emulación. Las pruebas de distribución corresponden a su etapa posterior.

## Archivos del pulido

- `FRONTEND/MyDesk/src/App.jsx`
- `FRONTEND/MyDesk/src/pages/Cash.jsx`
- `FRONTEND/MyDesk/src/pages/Dashboard.jsx`
- `FRONTEND/MyDesk/src/components/InventoryCombos.jsx`
- `FRONTEND/MyDesk/src/components/Modal.jsx`
- `FRONTEND/MyDesk/src/styles/{index,App,AccessScreen,Cash,Commercial,Dashboard,Inventory,Modal,Purchases,Settings}.css`
- `docs/{DECISIONS,PROGRESS,ROADMAP}.md`

## Capturas comparativas

- **acceso** · [Antes](pulido-v1-capturas/acceso-before.png) · [Después](pulido-v1-capturas/acceso-after.png)
- **dashboard** · [Antes](pulido-v1-capturas/dashboard-before.png) · [Después](pulido-v1-capturas/dashboard-after.png)
- **inventario** · [Antes](pulido-v1-capturas/inventario-before.png) · [Después](pulido-v1-capturas/inventario-after.png)
- **caja** · [Antes](pulido-v1-capturas/caja-before.png) · [Después](pulido-v1-capturas/caja-after.png)
