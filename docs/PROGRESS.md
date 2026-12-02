# Progreso de MyDesk

## Resumen operativo · 1 de diciembre de 2026

| Campo | Estado |
| --- | --- |
| Rama activa | `feat/modulos-principales`. Se conservaron los cambios del catálogo básico que estaban en el área de trabajo. |
| Tarea aprobada | Integrar los cinco módulos principales y recuperar el acceso con un código offline. |
| Implementado | Los cinco módulos y los respaldos manuales, diarios y restaurables. El alcance por módulo figura abajo. |
| Probado | `npm test` (9 pruebas), `npm run lint` y `npm run build`. Flujos integrados y recuperación de acceso probados en Electron con perfiles temporales. |
| Aprobación | Pendiente de revisión visual y funcional del usuario. |
| Pendientes | Revisar la recuperación de acceso. Compras y Proveedores, instalador y optimización quedan en la hoja de ruta. |
| Próxima tarea | Revisar el flujo integrado con un perfil descartable y cerrar con `!finalizar` cuando el usuario confirme. |
| Razonamiento recomendado | **GPT-6.2 Sol · MEDIUM** para la revisión funcional. **HIGH** para el siguiente objetivo de Compras y Proveedores, que integra recepciones, costos e Inventario. |
| Último commit | `9ecf0af feat: preparar MyDesk de escritorio con acceso local`. El trabajo actual está sin commit. |

## Módulos en revisión

- **Configuración.** Edita comercio, logo, tema, medio de pago preferido y contraseña. Usa ARS y permite cerrar sesión. El respaldo de SQLite incluye los comprobantes y el logo. La restauración valida el archivo y guarda una copia de recuperación.
- **Recuperación de acceso.** Código alfanumérico de ocho caracteres con hash scrypt y confirmación de guardado. Restablecimiento y rotación atómicos, bloqueo persistente tras intentos repetidos y correo de asistencia voluntario.
- **Inventario.** Categorías y productos desactivables, unidades de medida, hasta dos atributos de variante, búsqueda global, precio y margen vinculados, ajustes y reposiciones con motivo, historial y costo por SKU. La migración preserva el catálogo anterior y su stock fraccionado.
- **Ventas y deudores.** El carrito persiste en SQLite. La confirmación valida stock y conserva costo histórico. Los cobros mixtos, las deudas y los pagos posteriores se integran con Caja. La anulación conserva el motivo y registra la regularización pendiente.
- **Caja.** Una sesión abierta a la vez, movimientos por medio y clasificación, arqueo con observación obligatoria ante diferencias e historial de sesiones.
- **Dashboard.** Indicadores y gráficos a partir de los movimientos reales, filtros por período, alertas actuales y PDF con tablas del período. Los cobros de ventas anuladas siguen visibles mientras estén registrados en Caja.

## Verificación y continuación

- Las pruebas de backend cubren las migraciones, la precisión de costos, el aislamiento de variantes, la reversión de escrituras, el stock insuficiente, la idempotencia, el arqueo, las estadísticas, la restauración y la rotación del código con límite persistente de intentos.
- La prueba en Electron cubrió el acceso protegido, la creación de variantes, el ticket con pago mixto, la deuda con Caja cerrada, el cobro parcial, la anulación, el PDF, los comprobantes y la persistencia del carrito tras la reapertura. También se aplicó un respaldo al reiniciar y se comprobó la copia de recuperación. Los perfiles y archivos de prueba se crearon en la carpeta temporal.
- Se revisaron capturas de las pantallas y formularios renderizados en Electron. Se midió el ancho disponible a 660 × 520, 1366 × 768 y 1920 × 1080. Los diálogos de archivo recibieron rutas temporales en las pruebas automatizadas.
- La recuperación se probó en Electron a 660 × 520 con alta, confirmación, código incorrecto, reemplazo e ingreso tras reiniciar. El correo y el portapapeles se simularon para comprobar el enlace y el texto sin enviar mensajes ni cambiar el portapapeles real.
- Para revisar visualmente, iniciar con `npm run dev -- "--user-data-dir=$perfilPrueba"`, usando una ruta temporal nueva. Repetir la apertura con el mismo perfil para comprobar persistencia. Revisar los cinco módulos a 1366 × 768, 1920 × 1080 y con una ventana reducida.
