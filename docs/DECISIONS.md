# Decisiones aprobadas para MyDesk V1

Alcance confirmado por el usuario. El estado de implementación se registra en [PROGRESS.md](PROGRESS.md).

## Producto y experiencia

- El desarrollo funcional de V1 está finalizado. El cierre continúa con las correcciones de auditoría, seguidas del pulido estético y UI/UX, el testing integral final y la etapa de publicación en GitHub y distribución de MyDesk V1.0.0. El pulido requiere autorización. La creación y verificación del instalador pertenecen a distribución. [Roadmap](ROADMAP.md).
- El cierre de V1 congela las nuevas funcionalidades. Quedan postergados el cifrado completo de SQLite, las devoluciones comerciales avanzadas, el control físico masivo de inventario y el alcance de V2. Se mantienen las optimizaciones de Inventario, Ventas e Inicio. Una nueva refactorización de rendimiento requiere un problema funcional demostrado.

- Aplicación local y offline-first para una computadora Windows de un comercio pequeño o mediano. Stack aprobado en [ARCHITECTURE.md](ARCHITECTURE.md).
- Inicio es el Dashboard. Los informes se consultan y exportan desde allí. V1 excluye una sección independiente de Reportes, fichas de clientes, PDF individuales de tickets y pagos parciales a proveedores.
- Interfaz minimalista con dock lateral compacto, íconos pequeños con etiquetas y tipografía legible. El agente puede diseñar pantallas y el usuario revisa cada módulo.
- El pulido V1 unifica superficies, formularios y estados con el acento configurable. La navegación lateral permanece visible y el contenido principal se desplaza de forma independiente. Los gráficos de Inicio mantienen los datos originales y los valores exactos en ARS en tooltips y exportaciones. La interfaz respeta la preferencia de movimiento reducido.
- MyDesk V1 admite español e inglés offline. Español es el idioma inicial y el selector ES / EN está disponible desde el acceso, el menú lateral y los modales. La elección persiste por perfil de Electron. Ambos idiomas usan ARS, las convenciones decimales argentinas y la zona horaria local.
- Las traducciones se aplican al presentar la interfaz, los mensajes, los tickets y los reportes. Se conservan los nombres personalizados, los snapshots y el contenido original de los adjuntos. Las etiquetas históricas del sistema se localizan cuando su identidad puede verificarse. El destinatario y el asunto de recuperación mantienen sus valores acordados.

## Configuración inicial y acceso

- **Eliminar negocio** es la excepción voluntaria a la conservación del historial. Desde Zona de peligro exige aceptar la advertencia, escribir `ELIMINAR` en español o `DELETE` en inglés y revalidar la contraseña con el límite de intentos existente. Los respaldos externos y el idioma del perfil se conservan. El flujo vuelve al alta inicial con una base vacía.
- Antes de entrar a Inicio, la primera ejecución solicita nombre, rubro, contraseña y confirmación. Permite elegir el color principal y cargar un logo opcional. La base blanca con azul Francia es la predeterminada. También se ofrecen rojo, verde y violeta. El color podrá modificarse después.
- La configuración persiste en SQLite. En ejecuciones posteriores se pide únicamente la contraseña. Una vez autenticada, la interfaz muestra el comercio, el color elegido y, si fue cargado, su logo. MyDesk identifica al software.
- V1 tiene un acceso local de administrador. El backend valida las credenciales por IPC y protege el acceso a los datos. SQLite guarda el hash y su sal. La contraseña protege el acceso dentro de MyDesk y la base de datos permanece sin cifrar.
- El acceso se recupera offline con un código alfanumérico de ocho caracteres, sensible a mayúsculas y de un solo uso. SQLite guarda su hash scrypt y su sal. El restablecimiento reemplaza la contraseña y el código en una sola escritura, con un límite persistente de intentos.
- Un comercio existente recibe el código al confirmar su contraseña. Al restaurar un respaldo se invalida el código de esa copia y se emite otro después del siguiente ingreso. El correo al desarrollador permite solicitar asistencia. V1 excluye servicios externos de autenticación, cuentas múltiples, contraseñas maestras y puertas traseras.

## Inventario

- Categorías desplegables con búsqueda global por nombre, SKU, código de barras y variantes, independientemente de las categorías abiertas.
- Cada presentación nueva se registra como un producto independiente desde **Nuevo producto**. El mismo formulario se usa para editar desde Inventario. Las variantes ya guardadas se muestran como registros individuales y conservan su identidad interna, sus cantidades y su historial.
- El código puede ingresarse manualmente. Si queda vacío, MyDesk genera un código interno único. Los códigos de barras existentes siguen disponibles para búsqueda y ventas. Las nuevas funciones de códigos de barras quedan postergadas.
- La marca es opcional y se puede buscar desde Inventario.
- Los formatos son reutilizables y se identifican por su nombre normalizado. La referencia opcional admite hasta tres decimales y describe la presentación. El stock, su precisión y los importes se gestionan por separado.
- **Desactivar** retira temporalmente el registro de las operaciones. **Reactivar** restablece su disponibilidad. Una categoría inactiva impide editar, reponer y vender sus productos. Al reactivarla, los productos desactivados individualmente siguen inactivos.
- **Eliminar** requiere confirmación y retira definitivamente el registro del catálogo, con el stock que tenía al momento de la baja conservado en SQLite. La categoría y sus productos asociados se retiran en la misma transacción. Las ventas, cobros, movimientos, costos y demás registros históricos siguen vinculados a sus IDs originales. Los productos no disponibles de un carrito pendiente quedan excluidos de los importes y deben quitarse antes de confirmar.
- **Reutilizar parámetros** permite dar de alta un producto con el mismo código o una categoría con el mismo nombre de un registro eliminado. Los registros nuevos reciben un ID propio y empiezan con sus propios datos. La unicidad se mantiene entre registros activos e inactivos.
- Precio y margen editables en ambos sentidos. El margen se calcula sobre el precio de venta. Si cambia el costo de adquisición, se conserva el precio de venta y se recalcula el margen. El costo de existencias se calcula por promedio ponderado y los costos históricos de ventas se conservan.
- Ajustes de stock o costo con motivo obligatorio y reposiciones manuales con cantidad, costo y motivo. Historial de movimientos. Se bloquean las ventas con stock insuficiente.

## Ventas y deudores

- Búsqueda y selección de productos, carrito dentro de Ventas recuperable al reiniciar, edición de cantidades, eliminación de líneas, descuento porcentual o fijo y nota libre. El recargo se calcula al cobrar según la forma elegida. Se descarta el carrito global flotante.
- **Formas de pago** se administra desde Configuración. El nombre es único entre las habilitadas y el recargo admite cero y dos decimales. Las nuevas formas son virtuales. Efectivo permanece habilitado para mantener las operaciones físicas de Caja.
- Ticket corresponde a una venta cobrada. Deuda corresponde a mercadería entregada con saldo pendiente. En pagos mixtos, cada recargo se aplica al importe base de su propio pago y se redondea a centavos. En un cobro posterior, solo el capital abonado reduce el saldo. Cada pago conserva el nombre, porcentaje e importe de recargo de ese momento y puede asociar comprobantes PDF o imagen. El recargo entra a Caja con el cobro y no representa una comisión.
- **Historial** muestra una tabla paginada, con filtros combinables por fechas, cliente, ticket, estado y forma de pago. Los indicadores distinguen el total registrado, cobros de esas ventas y saldo pendiente. El detalle se obtiene al abrir el ticket en un modal. Las anulaciones requieren motivo. Al registrar una venta, se abre su ticket en Historial.
- Los nuevos tickets guardan la marca en cada línea y admiten documentos PDF, PNG y JPG de hasta 5 MB, incluidos durante el registro o incorporados después al consultar el detalle. Los documentos son independientes del pago, y agregarlos después conserva los importes originales. Las marcas antiguas se muestran cuando existe un valor histórico.
- Los nuevos PDF de Ventas y cobros pasan por qpdf en WebAssembly. Solo se aceptan archivos sin errores ni advertencias de la comprobación estructural estricta. Se verifica en un hilo separado antes de escribir y se mantienen 5 MB por archivo, 25 MB y 25 archivos por ticket. Los PDF que requieren contraseña se rechazan. Los adjuntos históricos se conservan byte por byte.
- Cada deuda es independiente y lleva un nombre libre. Admite pagos completos o parciales, saldo actualizado e historial con adjuntos por pago. El cobro posterior se registra una sola vez y no vuelve a mover el stock.

## Caja

- Una caja abierta a la vez, con efectivo inicial, ingresos y egresos clasificados, cobros de ventas y deudas y pagos a proveedores. Distingue efectivo de otros medios.
- **Dinero total** suma el efectivo registrado y el saldo virtual. El efectivo del negocio parte del capital o de la base histórica verificable y se actualiza con movimientos físicos y diferencias de arqueo. La apertura asigna efectivo a la sesión desde cero hasta el saldo disponible. Los egresos físicos deben caber tanto en el saldo global como en el esperado de la sesión. Los cobros por tarjeta sin acreditación verificable se informan por separado.
- **Caja del día** muestra la sesión abierta o el último cierre de la jornada. Su saldo teórico suma la apertura y los movimientos de la sesión en todos los medios. El arqueo sigue calculándose exclusivamente sobre el efectivo. La tabla de movimientos usa la fecha local e incluye todas las sesiones de ese día.
- La primera visita a Caja pide elegir entre empezar desde cero o declarar el capital disponible en efectivo y virtual. La elección se guarda una sola vez como operación independiente, incluso si su total es cero. Las ventas, los cobros y la apertura de Caja requieren que esta configuración esté completa. Las aperturas no aumentan el dinero disponible. Los comercios con capital o actividad financiera anterior se consideran configurados y conservan sus saldos.
- Inicio, Caja e Historial tienen períodos independientes en la zona local. Los rangos incluyen ambos días completos. Las consultas históricas de Caja muestran flujos y sesiones, con aperturas, cierres y arqueos en el detalle de la sesión. Los saldos actuales siguen disponibles al consultar otro período.
- Ventas cobradas y cobros posteriores requieren una caja abierta. Se admite registrar deudas sin cobro con caja cerrada.
- Cierre con arqueo, historial de sesiones y observación obligatoria ante sobrantes o faltantes. Las diferencias se registran en el cierre sin crear movimientos compensatorios ficticios. Cada movimiento se registra una sola vez.
- La apertura, el registro de movimientos y el arqueo se confirman en modales. Los detalles de movimientos y sesiones se consultan en ventanas de lectura.
- Los traslados internos requieren una sesión abierta. Se registran como dos movimientos vinculados, uno por cada saldo. El arqueo incorpora el movimiento físico y el saldo teórico agregado conserva el efecto neto cero. Los indicadores comerciales excluyen ambas contrapartidas.

## Combos de productos

- Inventario separa Productos de Combos. La migración 15 incorpora el tipo combo, su composición y la copia histórica del ticket. COMBOS se crea con el primer alta como categoría del sistema. Una categoría anterior con el mismo nombre conserva sus productos y su identidad.
- Cada combo tiene un SKU único en el catálogo, al menos dos unidades totales y una composición agrupada por ID de presentación. Las cantidades de productos fraccionados conservan hasta tres decimales. Un componente eliminado requiere elegir un reemplazo de forma explícita.
- El precio final se guarda al crear el combo. Cambiar su composición o descuento recalcula el precio al guardar. Para actualizar el precio con la misma composición y descuento, el editor ofrece un recálculo explícito. La disponibilidad, el costo, el precio acumulado, el ahorro, la ganancia bruta y el margen se calculan con datos actuales. La alerta de pérdida es informativa.
- La confirmación agrega las cantidades de todos los artículos físicos del carrito antes de validar stock. El ticket conserva una línea por combo, sus componentes y cantidades por combo, los precios y costos en la fecha de venta y el descuento propio aplicado al guardar. Caja y Dashboard usan el importe de la línea comercial y su costo acumulado.
- La anulación repone cantidades de líneas individuales y componentes de combos usando los IDs y cantidades históricos. Si un producto está eliminado, el reingreso queda asociado a su registro histórico. El ticket conserva los pagos y el saldo al anular, muestra cero cobrable y mantiene identificada la regularización financiera pendiente.

## Compras y proveedores

- El directorio presenta saldo pendiente de mercadería y envíos e historial por proveedor. Los pedidos congelan los datos del proveedor y las presentaciones correspondientes al momento del alta. La edición antes de la primera recepción registra una nueva versión.
- El PDF de orden de compra incluye comercio, proveedor, número, fecha, productos, marcas, SKU, cantidades y observaciones. Omite los importes del registro financiero.
- Recepción y pago son independientes. Los pagos de mercadería pueden ser mixtos y cubren todo el saldo adeudado. Cada envío mantiene su propia obligación. Los egresos requieren sesión abierta y fondos disponibles en el medio de origen. El efectivo también se limita al saldo del arqueo. Los medios habilitados son efectivo, transferencia y las formas que registran dinero disponible en esos saldos.
- La recepción actualiza el stock y el costo promedio ponderado en la misma transacción. El envío se prorratea por valor exacto de la mercadería recibida. Cuando toda la mercadería es gratuita se usa la cantidad. Se distribuyen todos los centavos y se conservan los precios de venta.
- Al editar un pedido pagado o cancelar unidades pendientes, la diferencia se convierte en saldo por pagar o reintegro pendiente. Se registra el reintegro al recibir el dinero. Con mercadería recibida, finalizar incompleto cancela únicamente las unidades pendientes.

## Dashboard

- Mes corriente y rango de fechas personalizado. Gráficos, movimientos de Caja y exportación de informes a PDF.
- Ventas devengadas, dinero efectivamente cobrado, ganancias brutas estimadas y deudas pendientes como indicadores diferenciados. Rankings de productos y categorías más vendidos y de productos más rentables, además de productos de baja rotación.
- Alertas de stock mínimo y costos sin actualizar en siete días. Las alertas de inventario reflejan el estado actual con cualquier período seleccionado.

## Continuidad de datos

- Respaldos automáticos diarios y manuales con base de datos y adjuntos. La restauración se valida. Los datos se mantienen fuera del repositorio y se preservan al actualizar la aplicación.
