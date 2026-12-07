# Arquitectura de MyDesk

## Estructura y responsabilidades

| Ubicación | Responsabilidad |
| --- | --- |
| `FRONTEND/MyDesk/` | Proyecto React y Vite. `src/main.jsx` monta `App.jsx`, que gestiona la navegación y el estado compartido. El Dashboard usa Recharts. |
| `BACKEND/` | `main.cjs`, `preload.cjs` y `launch.mjs` son las entradas de ejecución. El proceso principal registra los módulos IPC y abre SQLite. |
| `MyDesk-i18n/` | Catálogos ES/EN con claves planas, módulo compartido de interpolación y mapa de referencias de la integración original. |
| Raíz | Git, configuración general y dependencias compartidas cuando sean necesarias. Electron ya está declarado aquí. |
| `docs/` | Instrucciones operativas, alcance aprobado, roadmap y progreso. |

`BACKEND/` y `FRONTEND/` son las dos carpetas principales de código. El stack de V1 excluye TypeScript, Express, servicios cloud obligatorios, aplicaciones móviles, APIs remotas y autenticación multiusuario.

### Frontend · `FRONTEND/MyDesk/src/`

| Carpeta | Contenido |
| --- | --- |
| `pages/` | Acceso, recuperación, Inicio, Inventario, Nuevo producto, Ventas, Caja, Historial y Configuración. |
| `components/` | Modales, filtros, formularios, vistas parciales y detalles reutilizados entre pantallas. |
| `hooks/` | Hooks propios, como la consulta de formas de pago. |
| `i18n/` | Idioma activo, formato de fechas, resolución de mensajes y etiquetas del sistema. |
| `services/` | Preparación de adjuntos de venta para enviarlos por IPC. React usa el puente `window.mydesk` que expone Electron. |
| `utils/` y `validators/` | Períodos, formato comercial y presentación de inventario. Validación de importes decimales. |
| `styles/` y `assets/` | Hojas de estilo y recursos visuales. `public/` conserva los recursos publicados directamente por Vite. |

### Backend · `BACKEND/`

| Carpeta | Contenido |
| --- | --- |
| `database/` | Apertura, configuración, transacciones y orden de migraciones en `database.cjs`. |
| `migrations/` | Módulos SQL de migraciones, cargados en su orden original por `database.cjs`. |
| `repositories/` | Consultas y escrituras SQLite de los módulos comerciales. |
| `services/` | Reglas de negocio, coordinación de transacciones y respaldos. |
| `ipc/` | Registro de canales y controladores, incluido el acceso al comercio. |
| `security/` | Hash de credenciales y recuperación de acceso. |
| `validators/` y `utils/` | Validación de datos, importes, períodos y resultados de operaciones. |
| `tests/` | Pruebas automatizadas de backend y de utilidades compartidas con el frontend. |

## Arranque desde la raíz

- En una copia nueva, instalá dependencias con `npm ci` y `npm --prefix FRONTEND/MyDesk ci`.
- `npm run dev` abre Electron con Vite en `127.0.0.1:5173` desde la raíz o `FRONTEND/MyDesk/`. Al cerrar la ventana se detiene Vite.
- `npm run build` compila el frontend. `npm start` abre ese build desde el protocolo local `mydesk://app/` sin servidor Vite.
- `npm test` ejecuta `BACKEND/tests/*.test.cjs` con bases en memoria y directorios temporales.

## Internacionalización

- `MyDesk-i18n/es.json` y `en.json` mantienen paridad de claves y variables `{{nombre}}`. `catalog.mjs` busca la clave completa y resuelve los parámetros en una sola pasada. `translation-map.json` documenta las referencias originales.
- El frontend se suscribe al idioma activo y actualiza `lang` en el documento. Los formularios, filtros y avisos abiertos mantienen su estado. Los canales `app:get-language` y `app:set-language` validan el origen IPC y aceptan `es` o `en`. Electron guarda la preferencia en `language.json` dentro de `userData`.
- Los resultados IPC mantienen sus campos originales. Los mensajes traducibles incluyen metadatos opcionales como `messageI18n` y `stockWarningI18n` con la clave y los parámetros. React resuelve esos mensajes en el idioma activo. Los diálogos que crea la aplicación y los PDF localizan su propio contenido desde Electron.
- El idioma no requiere una migración de SQLite. En la etapa de distribución, el empaquetado debe incluir `MyDesk-i18n/catalog.mjs`, `es.json` y `en.json` además de `BACKEND/` y `FRONTEND/MyDesk/dist/`.

## Flujo de una operación

La eliminación de negocio usa IPC autenticado y un token asociado a la sesión para enlazar las dos confirmaciones. El marcador `business-reset.pending` se crea antes de borrar archivos. Electron detiene el temporizador de respaldos, bloquea la entrada de nuevos IPC del negocio, espera los activos y termina el worker de Inicio antes de cerrar SQLite. El servicio elimina solo nombres internos reconocidos en el perfil, crea la base mediante las migraciones actuales y verifica que esté vacía e íntegra antes de retirar el marcador. Si MyDesk se interrumpe, el arranque resuelve el marcador antes de considerar una restauración pendiente. La interfaz descarta el estado del comercio al desmontar el espacio de trabajo. En esta versión los borradores se guardan en SQLite y no hay un estado comercial persistido en Zustand.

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
- La migración 16 agrega tablas de proveedores, pedidos, líneas, recepciones, pagos y eventos. Cada pago o reintegro se vincula por clave foránea a su movimiento de Caja. La recepción conserva el costo y el identificador del movimiento de inventario por línea. Los traslados usan dos movimientos de la sesión con una clave de operación común y se excluyen de flujos comerciales.
- La migración 17 conserva las aperturas, movimientos y arqueos anteriores. Para un negocio sin capital toma como referencia el último conteo de cierre disponible, o la apertura de su primera sesión si nunca cerró. Registra la sesión de origen y aplica los flujos posteriores. Si no existe una referencia física, solamente se computan los movimientos físicos registrados. Los egresos, traslados y pagos validan fondos dentro de la misma transacción que escribe.
- La migración también persiste la espera de inicio de sesión y las huellas de solicitudes comerciales. Una clave nueva vincula la solicitud con su escritura dentro de la misma transacción. Un reintento histórico sin huella indica consultar la operación original para evitar repetirla.
- La restauración compara esquema e integridad SQLite y concilia registros comerciales antes y después de migrar la copia. Un rechazo conserva la base activa. Los nuevos adjuntos validan estructura, dimensiones y límites por ticket antes de escribirse como BLOB. Los documentos históricos se preservan.
- Inventario y Ventas consultan páginas filtradas de hasta 60 registros. Historial mantiene su paginación y agrega cobros para los indicadores desde SQLite. Las consultas del Dashboard usan una conexión SQLite de solo lectura en un hilo de trabajo. Las cifras que exceden el entero seguro de JavaScript viajan como cadenas de centavos cuando el contrato permite solo lectura. Las operaciones que precisan números seguros rechazan importes acumulados fuera de su límite operativo.

### Protección del perfil local

- La contraseña y el código de recuperación autorizan operaciones en MyDesk. SQLite y sus copias se guardan sin cifrado y los adjuntos forman parte de esos archivos. Aplican los permisos de Windows del perfil y de la carpeta de respaldos. Las copias exportadas deben quedar bajo acceso restringido.
- BitLocker o Cifrado de dispositivo cubren los archivos frente al acceso al equipo apagado y necesitan custodiar una clave de recuperación fuera del dispositivo. EFS protege archivos de una cuenta y requiere preservar su certificado de recuperación. El cifrado integrado a SQLite requeriría versionar el formato, proteger o recuperar las claves y migrar también respaldos y adjuntos. El alcance actual mantiene el formato SQLite y sus procedimientos de recuperación. [BitLocker y EFS](https://learn.microsoft.com/en-us/windows/security/operating-system-security/data-protection/bitlocker/faq) · [Extensión de cifrado de SQLite](https://www.sqlite.org/com/see.html).
- El respaldo manual usa una instantánea de SQLite. La copia diaria se hace al abrir MyDesk o durante su uso, en la carpeta externa elegida. La restauración valida una copia temporal, actualiza su esquema si corresponde y guarda una copia de recuperación antes de reemplazar la base. Se aplica en el próximo inicio.
- El empaquetado futuro debe incluir `package.json`, `BACKEND/` con sus módulos de ejecución y `FRONTEND/MyDesk/dist/` en sus rutas relativas actuales. El proceso principal carga el build local de Vite y resuelve el preload desde `BACKEND/`. La herramienta de empaquetado se define en la fase de distribución.
