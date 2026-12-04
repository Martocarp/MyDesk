# Progreso de MyDesk

## Resumen operativo · 4 de diciembre de 2026

| Campo | Estado |
| --- | --- |
| Rama activa | `feat/inventario-fase-2`. |
| Tarea aprobada | Refactorización estructural de MyDesk V1. |
| Implementado | Módulos de frontend y backend agrupados por responsabilidad, con las entradas de Electron y Vite en sus rutas habituales. |
| Probado | 36 pruebas, lint y build antes y después. Artefactos de Vite idénticos, esquema y datos iniciales de SQLite v15 iguales, e IPC verificado en Electron con perfiles descartables. |
| Aprobación | Fase 4 aprobada. Fase 5 en revisión. |
| Pendientes | Revisión visual del usuario y aprobación para iniciar la fase 6. |
| Próxima tarea | Revisar la pestaña Combos, su editor y los tickets en la ventana habitual del comercio. |
| Razonamiento recomendado | **LOW** para revisar los campos y las alertas en la interfaz. |
| Último commit | `a3a0bc4` · `feat: incorporar combos y validaciones de formularios`. |

## Módulos en revisión

- **Configuración.** Edita comercio, logo, tema, medio de pago preferido y contraseña. Usa ARS y permite cerrar sesión. El respaldo de SQLite incluye los comprobantes y el logo. La restauración valida el archivo y guarda una copia de recuperación.
- **Recuperación de acceso.** Código alfanumérico de ocho caracteres con hash scrypt y confirmación de guardado. Restablecimiento y rotación atómicos, bloqueo persistente tras intentos repetidos y correo de asistencia voluntario.
- **Inventario.** Cada presentación nueva es un producto independiente. El formulario incluye formato reutilizable y referencia numérica. Se puede buscar, filtrar por categoría y estado, editar y consultar movimientos. La baja definitiva requiere confirmación, conserva el historial y libera el código del producto o el nombre de la categoría.
- **Ventas y deudores.** El carrito persiste en SQLite. La confirmación valida stock y conserva costo histórico. Los cobros mixtos, las deudas y los pagos posteriores se integran con Caja. La anulación conserva el motivo y registra la regularización pendiente.
- **Caja.** Una sesión abierta a la vez, movimientos por medio y clasificación, arqueo con observación obligatoria ante diferencias e historial de sesiones.
- **Dashboard.** Indicadores y gráficos a partir de los movimientos reales, filtros por período, alertas actuales y PDF con tablas del período. Los cobros de ventas anuladas siguen visibles mientras estén registrados en Caja.

## Verificación y continuación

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
- Para revisar visualmente, iniciar con `npm run dev -- "--user-data-dir=$perfilPrueba"`, usando una ruta temporal nueva. Repetir la apertura con el mismo perfil para comprobar persistencia. Revisar los cinco módulos a 1366 × 768, 1920 × 1080 y con una ventana reducida.
