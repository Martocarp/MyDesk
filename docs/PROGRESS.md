# Progreso de MyDesk

## Resumen operativo · 2 de diciembre de 2026

| Campo | Estado |
| --- | --- |
| Rama activa | `feat/inventario-fase-2`. |
| Tarea aprobada | Correcciones de Fase 2 en Inventario. |
| Implementado | Vista Nuevo producto, marca opcional, formatos reutilizables y referencias de presentación. Eliminación física sin historial y confirmación explícita para el retiro. |
| Probado | `npm test` (12 pruebas), `npm run lint`, `npm run build` y recorrido en Electron con un perfil descartable a 660 × 520 y reinicio. |
| Aprobación | Fase 1 aprobada. Fase 2 pendiente de revisión del usuario. |
| Pendientes | Revisar la Fase 2. La Fase 3 espera aprobación. |
| Próxima tarea | Revisar en un perfil descartable el alta y la búsqueda por marca, los formatos y la eliminación de productos. |
| Razonamiento recomendado | **MEDIUM** por la revisión conjunta de UI, IPC y persistencia. |
| Último commit | `feat: corregir recuperación de acceso y renovar inventario`. |

## Módulos en revisión

- **Configuración.** Edita comercio, logo, tema, medio de pago preferido y contraseña. Usa ARS y permite cerrar sesión. El respaldo de SQLite incluye los comprobantes y el logo. La restauración valida el archivo y guarda una copia de recuperación.
- **Recuperación de acceso.** Código alfanumérico de ocho caracteres con hash scrypt y confirmación de guardado. Restablecimiento y rotación atómicos, bloqueo persistente tras intentos repetidos y correo de asistencia voluntario.
- **Inventario.** Cada presentación nueva es un producto independiente. Los registros anteriores se conservan y se muestran por separado. El formulario incluye formato reutilizable y referencia numérica. Inventario permite buscar, filtrar por categoría y estado, editar y consultar movimientos. El retiro requiere una confirmación explícita cuando el historial bloquea la eliminación definitiva.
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
- En Electron se verificaron ambas entradas a Nuevo producto, la creación y reutilización de formatos, las presentaciones 1 KG, 2 KG y 30 SERVICIOS, y la edición después de reiniciar. También se comprobó que cancelar el retiro conserva el estado, y que confirmarlo muestra la etiqueta Inactivo y conserva la venta original.
- Para revisar visualmente, iniciar con `npm run dev -- "--user-data-dir=$perfilPrueba"`, usando una ruta temporal nueva. Repetir la apertura con el mismo perfil para comprobar persistencia. Revisar los cinco módulos a 1366 × 768, 1920 × 1080 y con una ventana reducida.
