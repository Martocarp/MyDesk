# Roadmap de MyDesk V1

Cada fila define una tarea verificable. Las dependencias expresan requisitos de integración. Las tareas independientes pueden avanzar en paralelo cuando estén aprobadas. El alcance detallado está en [DECISIONS.md](DECISIONS.md).

| Fase | Tarea | Estado | Depende de | Criterio de aceptación |
| --- | --- | --- | --- | --- |
| Preparación | Configurar documentación y reglas de trabajo. | Completa | Repositorio existente | Documentos enlazados, alcance confirmado y estado inicial comprobado. |
| 1 · Base | Verificar el binario de Electron y conectar la ventana inicial al frontend existente. | Completa | Preparación | Electron abre la bienvenida de React en Windows. |
| 1 · Base | Definir scripts para desarrollo y build local. | Completa | Ventana inicial | `npm run dev` abre Electron desde la raíz o `FRONTEND/MyDesk/`. El build de Vite se carga sin servidor de desarrollo. |
| 1 · Base | Incorporar preload e IPC acotado. | Completa | Ventana inicial | La interfaz consulta la versión mediante un método IPC explícito con aislamiento activo. |
| 2 · Datos y configuración | Integrar SQLite y la migración inicial del comercio. | Completa | Base e IPC | La base se inicializa, migra y conserva su configuración al reiniciar. |
| 2 · Datos y configuración | Implementar asistente inicial, tema y logo opcional. | Completa | SQLite | Nombre, rubro y contraseña confirmada son obligatorios. Inicio aplica el color y muestra el logo solo si fue cargado. |
| 2 · Datos y configuración | Implementar acceso local de administrador. | Completa | SQLite y preload | En una nueva ejecución se pide solo la contraseña. El backend rechaza credenciales inválidas y bloquea los datos antes de autenticar. |
| 2 · Datos y configuración | Permitir modificar el color principal desde Configuración. | Pendiente | Sesión autenticada | El cambio se aplica en la interfaz y se conserva al reiniciar. |
| 3 · Inventario | Implementar catálogo, búsqueda y edición. | Pendiente | SQLite e IPC | Se pueden administrar categorías y productos simples o con variantes, y buscar sin desplegar categorías. |
| 3 · Inventario | Agregar costos, márgenes, ajustes y reposiciones. | Pendiente | Catálogo | Ajustes y reposiciones quedan en el historial con motivo. Se verifica el promedio ponderado y la actualización del margen. |
| 4 · Ventas y deudores | Implementar carrito y totales. | Pendiente | Catálogo | Carrito recuperable tras reinicio. Cantidades, descuentos, recargos y totales se calculan correctamente. |
| 4 · Ventas y deudores | Registrar ventas, deudas, historial y anulaciones. | Pendiente | Carrito y movimientos de inventario | Una deuda sin cobro funciona con caja cerrada. Se bloquea stock insuficiente y cada anulación conserva motivo e historial. |
| 4 · Ventas y deudores | Integrar tickets, cobros mixtos, pagos de deuda y comprobantes. | Pendiente | Ventas y apertura y movimientos de Caja | Los cobros requieren caja abierta, actualizan saldo y caja y preservan adjuntos. El cobro posterior no vuelve a mover stock. |
| 5 · Caja | Implementar apertura y movimientos. | Pendiente | SQLite e IPC | Se impide abrir una segunda caja y se distinguen efectivo, otros medios y conceptos. |
| 5 · Caja | Implementar cierre, arqueo e historial. | Pendiente | Apertura y movimientos | Se guardan diferencias con observación, sin movimientos ficticios. Se pueden consultar sesiones anteriores. |
| 6 · Compras y proveedores | Crear directorio y pedidos con exportación de cotización. | Pendiente | Catálogo | Se edita el pedido tipo planilla y se exporta una solicitud sin precios. |
| 6 · Compras y proveedores | Confirmar compras y recibir mercadería parcialmente. | Pendiente | Pedidos y costos de inventario | Envío distribuido proporcionalmente. Solo la cantidad recibida actualiza stock y costo. |
| 6 · Compras y proveedores | Integrar pago de proveedores. | Pendiente | Compras y movimientos de Caja | Se registra una compra pendiente o un pago total, sin duplicar movimientos. |
| 7 · Dashboard | Calcular indicadores, rankings y alertas. | Pendiente | Inventario, ventas, deudas y Caja | Se distinguen ventas devengadas y cobros. Las alertas reflejan el estado actual y los indicadores respetan el período. |
| 7 · Dashboard | Mostrar gráficos, filtros y exportación. | Pendiente | Indicadores | Funcionan el filtro del mes y el rango personalizado, y el PDF refleja la selección. |
| 8 · Estabilidad y distribución | Crear respaldos y restauración. | Pendiente | SQLite y adjuntos | Respaldo diario y manual incluye los datos y comprobantes. Una copia inválida no sustituye datos activos. |
| 8 · Estabilidad y distribución | Verificar integración y distribuir en Windows. | Pendiente | Flujos integrados y respaldos | El instalador funciona offline y una actualización preserva datos y adjuntos. |
| 9 · Optimización | Medir rendimiento y consumo y ajustar la interfaz. | Pendiente | Base estable de fase 8 | Las mejoras se verifican con mediciones o comprobaciones concretas sin regresiones comerciales. |

## Próximos objetivos

Permitir el cambio de color desde Configuración después de ingresar. La recuperación de acceso queda pendiente de decisión. Para la integración de los cobros de fase 4, adelantar la apertura y los movimientos de Caja cuando se apruebe esa tarea.
