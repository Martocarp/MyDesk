# Arquitectura de MyDesk

## Estructura y responsabilidades

| Ubicación | Responsabilidad |
| --- | --- |
| `FRONTEND/` | Proyecto React y Vite en `FRONTEND/MyDesk/`. Pantallas, formularios, estilos y temas en JavaScript y JSX. El Dashboard usa Recharts. |
| `BACKEND/` | Lanzador, proceso principal, preload, registro de IPC, acceso, repositorios y servicios de Inventario, Ventas, Caja y Dashboard. `database.cjs` aplica las migraciones en orden. |
| Raíz | Git, configuración general y dependencias compartidas cuando sean necesarias. Electron ya está declarado aquí. |
| `docs/` | Instrucciones operativas, alcance aprobado, roadmap y progreso. |

`BACKEND/` y `FRONTEND/` son las dos carpetas principales de código. El stack de V1 excluye TypeScript, Express, servicios cloud obligatorios, aplicaciones móviles, APIs remotas y autenticación multiusuario.

## Arranque desde la raíz

- En una copia nueva, instalá dependencias con `npm ci` y `npm --prefix FRONTEND/MyDesk ci`.
- `npm run dev` abre Electron con Vite en `127.0.0.1:5173` desde la raíz o `FRONTEND/MyDesk/`. Al cerrar la ventana se detiene Vite.
- `npm run build` compila el frontend. `npm start` abre ese build desde el protocolo local `mydesk://app/` sin servidor Vite.
- `npm test` ejecuta pruebas de backend con bases en memoria y perfiles temporales.

## Flujo de una operación

`React → API de preload → IPC → servicio → repositorio → SQLite`

El proceso principal valida la entrada y aplica las reglas comerciales. El servicio coordina las escrituras relacionadas dentro de una transacción. React mantiene el estado de cada pantalla y recibe los resultados por IPC. SQLite conserva el estado comercial y el borrador del carrito.

Los handlers IPC admiten el frame principal de la ventana de MyDesk en la URL esperada. El backend conserva la sesión en memoria y exige autenticación para acceder a los módulos, cambiar el perfil o exportar datos.

Los formularios emergentes comparten un componente basado en `dialog` nativo. React administra el formulario y su validación visual. El modal gestiona Escape, el foco y el descarte de cambios en la misma ventana.

Caja consulta fondos, sesión y movimientos de la fecha local en una transacción de lectura. El IPC pagina los movimientos sin perder el alcance de la jornada. El saldo disponible es una estimación del registro local y no consulta saldos bancarios ni liquidaciones de tarjetas.

## Seguridad e integridad

- Mantener `contextIsolation` y acceso directo de Node.js deshabilitado en el renderer. Exponer métodos específicos mediante preload, con canales IPC acotados y validación en el proceso principal.
- Validar stock, cantidades, importes y reglas de Caja en el backend antes de confirmar operaciones. Evitar duplicaciones de dinero e inventario ante reintentos. Conservar precios y costos históricos y registrar correcciones y anulaciones.
- Usar datos descartables para pruebas. Excluir datos comerciales y comprobantes de Git.

## Persistencia y distribución

- La base `mydesk.sqlite` se guarda bajo `app.getPath('userData')`. Desarrollo usa el perfil `MyDesk Dev` y `--user-data-dir` permite crear perfiles descartables. Los logos y comprobantes se guardan como BLOB en SQLite.
- La migración 11 agrega `deleted_at` a categorías, productos y presentaciones. Migra las tablas afectadas por las restricciones anteriores y sus referencias directas dentro de una transacción con claves foráneas habilitadas. Los índices únicos parciales reservan el nombre normalizado de la categoría y el código normalizado del producto mientras `deleted_at` sea nulo. Las consultas operativas excluyen los registros eliminados. Las consultas históricas conservan las referencias por ID.
- La migración 12 agrega el catálogo de formas de pago y registra la forma elegida junto con su nombre y recargo en cada cobro nuevo. Conserva los medios contables existentes para clasificar Caja. Las formas personalizadas usan el grupo virtual de transferencias para la agregación y preservan su identidad y nombre propios en movimientos e historial. La preferencia del comercio puede apuntar a una forma del catálogo.
- La migración 13 agrega el capital inicial, los documentos de venta y la marca histórica por línea. Los documentos siguen el mecanismo de respaldo SQLite de los comprobantes y se cargan por ID cuando se consultan. Las consultas de período usan parámetros y convierten fechas locales a un intervalo UTC con fin exclusivo. Caja indexa fechas de movimientos y sesiones.
- La migración 14 agrega el indicador `business.cash_initialized`. Reconoce los comercios con un registro de capital o actividad financiera existente. La confirmación del primer ingreso a Caja guarda el capital y marca el comercio como configurado en una sola transacción. Los reintentos conservan el registro original.
- El respaldo manual usa una instantánea de SQLite. La copia diaria se hace al abrir MyDesk o durante su uso, en la carpeta externa elegida. La restauración valida una copia temporal, actualiza su esquema si corresponde y guarda una copia de recuperación antes de reemplazar la base. Se aplica en el próximo inicio.
- El empaquetado futuro combina el build de Vite y el backend de Electron en un instalador de Windows. La aplicación distribuida debe arrancar sin servidor de desarrollo y funcionar offline. La herramienta de empaquetado se define en la fase de distribución.
