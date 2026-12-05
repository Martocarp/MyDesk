# Roadmap de MyDesk V1

Cada fila define una tarea verificable. Las dependencias expresan requisitos de integración. Las tareas independientes pueden avanzar en paralelo cuando estén aprobadas. El alcance detallado está en [DECISIONS.md](DECISIONS.md).

**En revisión** indica que el flujo está implementado y se ejecutaron pruebas. La aprobación visual y funcional queda a cargo del usuario.

| Fase | Tarea | Estado | Depende de | Criterio de aceptación |
| --- | --- | --- | --- | --- |
| Preparación | Configurar documentación y reglas de trabajo. | Completa | Repositorio existente | Documentos enlazados, alcance confirmado y estado inicial comprobado. |
| 1 · Base | Verificar el binario de Electron y conectar la ventana inicial al frontend existente. | Completa | Preparación | Electron abre la bienvenida de React en Windows. |
| 1 · Base | Definir scripts para desarrollo y build local. | Completa | Ventana inicial | `npm run dev` abre Electron desde la raíz o `FRONTEND/MyDesk/`. El build de Vite se carga sin servidor de desarrollo. |
| 1 · Base | Incorporar preload e IPC acotado. | Completa | Ventana inicial | La interfaz consulta la versión mediante un método IPC explícito con aislamiento activo. |
| 2 · Datos y configuración | Integrar SQLite y la migración inicial del comercio. | Completa | Base e IPC | La base se inicializa, migra y conserva su configuración al reiniciar. |
| 2 · Datos y configuración | Implementar asistente inicial, tema y logo opcional. | Completa | SQLite | Nombre, rubro y contraseña confirmada son obligatorios. Inicio aplica el color y muestra el logo solo si fue cargado. |
| 2 · Datos y configuración | Implementar acceso local de administrador. | Completa | SQLite y preload | En una nueva ejecución se pide solo la contraseña. El backend rechaza credenciales inválidas y bloquea los datos antes de autenticar. |
| 2 · Datos y configuración | Editar comercio, apariencia, medio preferido y contraseña. | En revisión | Sesión autenticada | Los cambios persisten. Al cerrar sesión, el backend vuelve a proteger las operaciones. |
| 2 · Datos y configuración | Recuperar la contraseña con un código offline. | Completa | Acceso local y SQLite | El código se confirma al generarse, se reemplaza al restablecer y los reintentos se limitan. El contacto por correo permite pedir asistencia. |
| 3 · Inventario | Implementar catálogo, búsqueda y edición. | En revisión | SQLite e IPC | Vista Nuevo producto con formatos reutilizables, baja temporal, reactivación y baja definitiva que conserva el historial y libera código o nombre para nuevas altas. |
| 3 · Inventario | Agregar costos, márgenes, ajustes y reposiciones. | En revisión | Catálogo | Ajustes y reposiciones quedan en el historial con motivo. Se verifica el promedio ponderado y la actualización del margen. |
| 4 · Validaciones de formularios y datos | Verificar entradas numéricas, texto, fechas y adjuntos. Ajustar los formularios. | Completa | Flujos existentes de MyDesk | Campos obligatorios explícitos, coma decimal, centavos y stock fraccionado exactos, errores comprensibles y adjuntos validados antes de registrar. En Nuevo producto, Nombre aparece antes del SKU. |
| 5 · Combos de productos | Crear y administrar combos y registrarlos en Ventas. | En revisión | Catálogo y aprobación de la fase 4 | Precio fijo tras guardar, disponibilidad por componentes, alerta de pérdida, validación conjunta del carrito y ticket histórico con composición. |
| 6 · Compras, proveedores y traslados | Gestionar proveedores y pedidos y exportar la orden. | En revisión | Catálogo | Directorio con saldo e historial, pedidos editables antes de la recepción y PDF sin precios. |
| 6 · Compras, proveedores y traslados | Recibir mercadería y pagar pedidos y envíos. | En revisión | Inventario y Caja | La recepción actualiza solo las unidades recibidas y distribuye el envío. Los pagos completos, las cancelaciones y los reintegros conservan su historial. |
| 6 · Compras, proveedores y traslados | Trasladar dinero y consultar movimientos en Historial. | En revisión | Caja | Cada traslado actualiza los saldos de origen y destino en una transacción. El total disponible se conserva. |
| 7 · Control comercial y financiero | Probar primero los módulos comerciales y documentar qué está implementado y qué falta. | Pendiente | Flujos existentes de Ventas, Deudores, Caja, Historial e Inicio | La prueba identifica los flujos operativos y los pendientes antes de planificar cambios. |
| 7 · Control comercial y financiero | Revisar ventas, deudas, historial, arqueos y cobros. | Flujo existente | Verificación inicial de fase 7 | Se comprueban el carrito persistente, el stock, los cobros mixtos y posteriores, los comprobantes y la separación entre saldo disponible y Caja diaria. |
| 7 · Control comercial y financiero | Revisar indicadores, alertas, gráficos, filtros y exportación. | Flujo existente | Verificación inicial de fase 7 | Se distinguen ventas devengadas y cobros. Los gráficos y el PDF respetan el período. |
| 8 · Seguridad, respaldos y optimización | Verificar acceso, copias y restauración. Medir rendimiento y consumo. | Pendiente | Flujos integrados y respaldo existente | La restauración preserva datos y adjuntos, y las mejoras se comprueban con mediciones y pruebas de regresión. |
| 9 · Pulido estético y UI/UX | Refinar la interfaz y comprobar navegación y adaptación al tamaño de ventana. | Pendiente | Flujos y rendimiento verificados | Los ajustes preservan la distribución aprobada de MyDesk y permiten completar operaciones en ventanas compactas. |
| 10 · Publicación y distribución | Preparar y verificar el instalador de Windows. | Pendiente | Aprobación de las fases anteriores | El instalador funciona offline y una actualización preserva los datos y adjuntos. |

## Próximos objetivos

Revisar Compras, Proveedores y los traslados de Caja. La fase 7 requiere aprobación para iniciar. El carrito global flotante queda descartado y las nuevas funciones de códigos de barras quedan postergadas.
