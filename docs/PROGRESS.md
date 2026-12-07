# Progreso de MyDesk

## Pulido definitivo de V1 · 7 de diciembre de 2026

- El trabajo sigue en `translate` con los cambios previos conservados. Se pulieron la navegación fija, los estilos comunes, Inicio y Recharts, la adaptación de las pantallas y las transiciones. Se retiraron los emojis del sistema detectados y se conservó la billetera de Caja.
- En perfiles descartables se verificaron ES/EN, los cuatro acentos, los cinco tamaños solicitados, una ventana de 660 × 520 y una escala emulada de 125 %. Pasaron 59 pruebas automatizadas, lint y build.
- Próxima tarea sujeta a aprobación: testing integral final. **MEDIUM** para recorrer operaciones completas, persistencia y restauración sobre perfiles aislados.

## Eliminar negocio · 7 de diciembre de 2026

- Se agregó Zona de peligro al final de Configuración en ES/EN, con advertencia, aceptación explícita, palabra exacta y nueva verificación de contraseña. La sesión se reemplaza por el alta inicial cuando SQLite vacía pasa la verificación.
- El borrado retira `mydesk.sqlite`, sus archivos auxiliares, las copias internas de recuperación y restauración y `backup-settings.json`, incluidos temporales reconocidos. Los adjuntos, credenciales, historial y carritos están dentro de SQLite. Los respaldos externos, `language.json` y los demás archivos del perfil se conservan.
- Pasaron 59 pruebas de backend, lint y build. En Electron se verificaron cancelaciones, campos obligatorios, palabra incorrecta, acceso sin sesión, contraseña incorrecta, límite de intentos y solicitudes simultáneas. Se eliminaron comercios ficticios vacío y con historial, se simuló una interrupción y se verificaron el reinicio, la persistencia del idioma, una nueva contraseña y código de recuperación y la primera venta del nuevo negocio. También se probó la restauración de un respaldo externo mediante el servicio existente.
- Si el sistema impide retirar un archivo interno, el marcador mantiene bloqueado el acceso a datos parciales y permite completar la eliminación al abrir MyDesk cuando el archivo vuelva a estar disponible. El borrado de archivos es lógico a nivel del sistema de archivos.
- Próxima tarea, sujeta a aprobación: pulido estético y UI/UX. **MEDIUM** para revisar flujos, pantallas bilingües y tamaños de ventana.

## Resumen operativo · 7 de diciembre de 2026

| Campo | Estado |
| --- | --- |
| Rama activa | `translate`, creada desde `main` en `cdc62e5`. |
| Tarea aprobada | Internacionalización ES/EN de MyDesk V1 antes del pulido. |
| Implementado | Selector ES / EN desde el acceso, el menú lateral y los modales. Traducción inmediata persistente por perfil con catálogos locales compartidos entre React y Electron. Se usaron 1.135 claves originales del mapa de 1.462 referencias y se incorporaron 21 claves para estados, plurales, accesibilidad y validación. |
| Integridad | Se preservan las reglas comerciales, ARS, la zona horaria local, los nombres personalizados y los adjuntos históricos. La preferencia se guarda en `language.json` sin migración de SQLite. |
| Verificado | 56 pruebas automatizadas aprobadas, lint y build correctos. En Electron se recorrieron ocho pantallas a 660 × 520 y 1366 × 768 en ES/EN. Se verificó la persistencia tras reiniciar, los formularios, el carrito, los filtros, los saldos, los tickets y los respaldos. Vite cargó el catálogo compartido en desarrollo. |
| Límites | Windows y Chromium siguen proporcionando parte de los controles nativos. Se conserva el texto histórico sin identidad verificable y el contenido de los adjuntos. Vite advierte que el bloque principal minificado ocupa unos 551 kB. |
| Próxima tarea | Revisar y aprobar el alcance del pulido estético y UI/UX. |
| Razonamiento recomendado | **MEDIUM** para revisar pantallas y formularios en ambos idiomas y distintos tamaños de ventana. |

El recorrido guardó dos PDF de compra y dos de Inicio, uno de cada tipo por idioma. qpdf verificó los cuatro archivos. El respaldo generado en un directorio descartable pasó `PRAGMA integrity_check` y conservó la venta de la prueba.

## Resumen anterior · 5 de diciembre de 2026

| Campo | Estado |
| --- | --- |
| Rama activa | `feat/inventario-fase-2`. |
| Tarea aprobada | Cierre de correcciones de auditoría de MyDesk V1.0.0. El desarrollo funcional está finalizado y las nuevas funcionalidades están congeladas. |
| Implementado | qpdf en WebAssembly reemplaza la validación PDF propia. Se conserva la migración 17 y los cambios de Caja, respaldos, reintentos, stock, acceso, precisión y paginación verificados en la auditoría. |
| Probado | 52 pruebas automatizadas, 16 comprobaciones comerciales, 2 de interrupción y 48 de interfaz en 12 recorridos con Electron 45.6.1. Pasaron lint, compilación y auditoría npm de la raíz. Evidencia en `tmp/cierre-auditoria-2026-12-05/`. |
| Aprobación | Correcciones de auditoría verificadas. El pulido estético y UI/UX requiere autorización. |
| Pendientes | Pulido, testing integral final y distribución. Se documentó el costo de las agregaciones grandes de Inicio como riesgo residual. El instalador se crea y verifica en distribución. |
| Próxima tarea | Pulido estético y UI/UX después de la autorización. |
| Razonamiento recomendado | **MEDIUM** para revisar navegación, consistencia visual y tamaños de ventana con los flujos aprobados. |
| Último commit | `4f891af` · `1ra AUDITORIA`. |

## Módulos en revisión

- **Configuración.** Edita comercio, logo, tema, medio de pago preferido y contraseña. Usa ARS y permite cerrar sesión. El respaldo de SQLite incluye los comprobantes y el logo. La restauración valida el archivo y guarda una copia de recuperación.
- **Recuperación de acceso.** Código alfanumérico de ocho caracteres con hash scrypt y confirmación de guardado. Restablecimiento y rotación atómicos, bloqueo persistente tras intentos repetidos y correo de asistencia voluntario.
- **Inventario.** Cada presentación nueva es un producto independiente. El formulario incluye formato reutilizable y referencia numérica. Se puede buscar, filtrar por categoría y estado, editar y consultar movimientos. La baja definitiva requiere confirmación, conserva el historial y libera el código del producto o el nombre de la categoría.
- **Ventas y deudores.** El carrito persiste en SQLite. La confirmación valida stock y conserva costo histórico. Los cobros mixtos, las deudas y los pagos posteriores se integran con Caja. La anulación conserva el motivo y registra la regularización pendiente.
- **Caja.** Una sesión abierta a la vez, movimientos por medio y clasificación, arqueo con observación obligatoria ante diferencias e historial de sesiones.
- **Dashboard.** Indicadores y gráficos a partir de los movimientos reales, filtros por período, alertas actuales y PDF con tablas del período. Los cobros de ventas anuladas siguen visibles mientras estén registrados en Caja.

## Verificación y continuación

- La auditoría integral del 4 de diciembre registró 114 comprobaciones, 102 aprobadas y 12 fallidas. Confirmó retiros superiores al efectivo disponible, aperturas que generan faltantes ficticios al cerrar, cambios de saldo al abrir Caja en perfiles históricos y aceptación de respaldos con importes inconciliables. Los informes y la evidencia se conservaron localmente en `tmp/auditoria-mydesk-v1-2026-12-04/`.
- El 5 de diciembre se corrigieron y verificaron los tres casos de Caja, el rechazo del respaldo inconciliable y el agregado exacto de centavos. Los escenarios SIM-01 y SIM-02 volvieron a conciliar efectivo, fondos virtuales, inventario, obligaciones y ganancias. Se mantuvo separado el informe de la auditoría original.
- El cierre verificó MD-01 a MD-13 y reemplazó el parser propio de PDF sin cambios de esquema. Los PDF con referencias dañadas, truncamiento o contraseña se rechazaron antes de guardar. Se conservaron los adjuntos históricos y las optimizaciones de Inventario, Ventas e Inicio.
- Las pruebas de backend cubren las migraciones, la precisión de costos, el aislamiento de variantes, la reversión de escrituras, el stock insuficiente, la idempotencia, el arqueo, las estadísticas, la restauración y la rotación del código con límite persistente de intentos.
- La prueba en Electron cubrió el acceso protegido, la creación de variantes, el ticket con pago mixto, la deuda con Caja cerrada, el cobro parcial, la anulación, el PDF, los comprobantes y la persistencia del carrito tras la reapertura. También se aplicó un respaldo al reiniciar y se comprobó la copia de recuperación. Los perfiles y archivos de prueba se crearon en la carpeta temporal.
- Se revisaron capturas de las pantallas y formularios renderizados en Electron. Se midió el ancho disponible a 660 × 520, 1366 × 768 y 1920 × 1080. Los diálogos de archivo recibieron rutas temporales en las pruebas automatizadas.
- La recuperación se probó en Electron a 660 × 520 con alta, confirmación, código incorrecto, reemplazo e ingreso tras reiniciar. El correo y el portapapeles se simularon para comprobar el enlace y el texto sin enviar mensajes ni cambiar el portapapeles real.
- En la Fase 1 se verificaron el pegado con espacios, el hash y la sal en SQLite, el rechazo del código anterior y el bloqueo de cinco minutos tras cinco intentos incorrectos, incluso después de reiniciar Electron. El comercio y una categoría de Inventario de prueba seguían disponibles al ingresar con la nueva contraseña. Se comprobó el destinatario, asunto y cuerpo exactos del borrador, además de la copia de la dirección ante un fallo simulado del cliente de correo.
- En la Fase 2 se verificaron el alta simple y con tres variantes, el margen sobre venta, los campos heredados, la edición sin cambiar IDs y el rechazo de duplicados. Se probó la eliminación con y sin historial, el rechazo de una confirmación desactualizada y la reversión completa ante un fallo. La migración 9 conservó IDs, SKU y stock fraccionado al reabrir SQLite.
- La corrección de Fase 2 agrega la migración 10 con el catálogo de formatos y dos columnas opcionales de presentación. Las pruebas comprobaron la reapertura de una base 9 con productos vinculados, la edición individual con IDs estables y la preservación de ventas y movimientos al retirar un producto.
- En Electron se verificaron ambas entradas a Nuevo producto, la creación y reutilización de formatos, las presentaciones 1 KG, 2 KG y 30 SERVICIOS, y la edición después de reiniciar.
- La migración 11 conserva los IDs, costos y líneas de venta de una base anterior y mantiene las claves foráneas activas. La prueba en Electron comprobó que cancelar conserva el producto, que la baja definitiva lo retira de Inventario y de las nuevas ventas, y que al reiniciar se mantienen las bajas, los registros recreados y las ventas anteriores.
- La migración 12 conserva los importes de ventas anteriores con recargo manual. En Electron se verificaron las tasas del 0 %, 1,5 % y 5 %, el rechazo de duplicados y tasas negativas, la compra completa y el pago mixto. Después de editar la forma al 10 % y reiniciar, ambos cobros anteriores seguían mostrando el 5 %.
- En Caja se verificaron la apertura, los errores de validación, el descarte de cambios, el foco al cerrar, ingresos y egresos, cobros de ventas y deudas, el arqueo con diferencia, la consulta de movimientos y sesiones, la ocultación de importes y la persistencia tras reiniciar. Se verificó por separado que la paginación de la jornada no duplica movimientos de distintas sesiones.
- La migración 13 agrega capital inicial, documentos de ventas y marca histórica. En Electron se verificó capital de $150,00, apertura por $20,00 sin duplicar fondos, venta mixta por $231,25 con descuento y recargo, un PDF durante la venta y una imagen incorporada después. Se combinaron filtros de cliente, ticket, estado y forma de pago. Se consultó el mes anterior desde Caja con el dinero disponible en $381,25 antes y después de reiniciar.
- La migración 14 incorpora el estado de configuración de Caja. Las pruebas verificaron la detección de capital previo y de actividad histórica, la reversión de un fallo al guardar y el rechazo de operaciones antes de configurar. En Electron se confirmó que aplazar el modal hace que vuelva al regresar a Caja, que ambos caminos guardan un único registro y que la apertura, el cierre y el reinicio conservan los saldos.
- La fase 4 mantiene el esquema SQLite. Las pruebas agregadas cubren campos obligatorios omitidos o inválidos, redondeo y fracciones, normalización de texto, límites de calendario y el rechazo de un comprobante con extensión incorrecta sin cambios en el carrito, el stock ni Caja.
- En Electron se comprobó el alta y la edición con su orden de campos correspondiente, la validación del margen, las tasas decimales, el pago mixto con adjuntos, los cobros de deuda, los filtros combinados, el arqueo y la opción de quitar el logo. El recorrido usó un comercio ficticio. Se revisaron Nuevo producto y Caja en ventana compacta a 660 × 520, además del recorrido a 1366 × 900.
- La migración 15 agrega la categoría administrada, el tipo combo, las composiciones persistentes y la copia histórica por línea de venta. Las pruebas de fase 5 verifican descuentos fijos y porcentuales, agrupación de componentes, stock compartido y reversión transaccional, advertencias de rentabilidad, deudas, Caja, Dashboard, anulaciones y reapertura de SQLite.
- En Electron se verificaron el alta con dos filas del mismo producto, el modal a 660 × 520, el filtro Requieren revisión y la venta por $72.000 de un combo marcado para revisión con un cobro de $30.000. Al reabrir la aplicación se conservaron la disponibilidad, la deuda y la composición histórica.
- La refactorización reubica 74 archivos y ajusta rutas de imports y de pruebas. En desarrollo se probó el arranque con Vite desde `FRONTEND/MyDesk/`, el alta del comercio y la inicialización de Caja. Con el build local se probó una venta parcial de un combo y su persistencia tras reabrir Electron. El esquema y los datos iniciales se compararon en bases en memoria.
- Electron también abrió una copia temporal con el `package.json`, los módulos de ejecución de `BACKEND/` y `FRONTEND/MyDesk/dist/`. El instalador de Windows queda para la fase de distribución.
- La fase 6 verifica en SQLite el prorrateo de $20.000 en $16.000 y $4.000, el costo ponderado de $19.800, el pago mixto, el saldo de envíos y la reversión de un traslado cuando falla su segundo movimiento. La migración 16 y la restauración conservaron recepciones, pagos y sus relaciones. En Electron se comprobó también el pago del envío por separado después de reabrir el perfil descartable.
- Para revisar visualmente, iniciar con `npm run dev -- "--user-data-dir=$perfilPrueba"`, usando una ruta temporal nueva. Repetir la apertura con el mismo perfil para comprobar persistencia. Revisar los cinco módulos a 1366 × 768, 1920 × 1080 y con una ventana reducida.
