# Arquitectura de MyDesk

## Estructura y responsabilidades

| Ubicación | Responsabilidad |
| --- | --- |
| `FRONTEND/` | Proyecto React y Vite en `FRONTEND/MyDesk/`. Pantallas, componentes, formularios, estilos y temas en JavaScript y JSX. Zustand para estado compartido y Recharts para gráficos. |
| `BACKEND/` | Lanzador local (`launch.mjs`), proceso principal (`main.cjs`), preload (`preload.cjs`), migraciones SQLite (`database.cjs`) y acceso local (`access.cjs`). |
| Raíz | Git, configuración general y dependencias compartidas cuando sean necesarias. Electron ya está declarado aquí. |
| `docs/` | Instrucciones operativas, alcance aprobado, roadmap y progreso. |

`BACKEND/` y `FRONTEND/` son las dos carpetas principales de código. El stack de V1 excluye TypeScript, Express, servicios cloud obligatorios, aplicaciones móviles, APIs remotas y autenticación multiusuario.

## Arranque desde la raíz

- En una copia nueva, instalá dependencias con `npm ci` y `npm --prefix FRONTEND/MyDesk ci`.
- `npm run dev` abre Electron con Vite en `127.0.0.1:5173` desde la raíz o `FRONTEND/MyDesk/`. Al cerrar la ventana se detiene Vite.
- `npm run build` compila el frontend. `npm start` abre ese build desde el protocolo local `mydesk://app/` sin servidor Vite.

## Flujo de una operación

`React → API de preload → IPC → servicio → repositorio → SQLite`

El proceso principal valida la entrada y aplica las reglas comerciales. El servicio coordina las escrituras relacionadas dentro de una transacción. El resultado vuelve a React por IPC. Zustand mantiene el estado de la interfaz. SQLite conserva el estado de negocio persistente.

Los handlers IPC admiten el frame principal de la ventana de MyDesk en la URL esperada. El backend conserva la sesión en memoria y requiere autenticación para leer el perfil del comercio.

## Seguridad e integridad

- Mantener `contextIsolation` y acceso directo de Node.js deshabilitado en el renderer. Exponer métodos específicos mediante preload, con canales IPC acotados y validación en el proceso principal.
- Validar stock, cantidades, importes y reglas de Caja en el backend antes de confirmar operaciones. Evitar duplicaciones de dinero e inventario ante reintentos. Conservar precios y costos históricos y registrar correcciones y anulaciones.
- Usar datos descartables para pruebas. Excluir datos comerciales y comprobantes de Git.

## Persistencia y distribución

- La base `mydesk.sqlite` se guarda bajo `app.getPath('userData')`, fuera del repositorio y de los archivos del instalador. Desarrollo usa el perfil `MyDesk Dev`. La migración inicial crea la configuración del comercio.
- Los respaldos diarios y manuales incluyen base y adjuntos. Validar la restauración antes de sustituir datos activos y verificar la continuidad de datos al actualizar.
- El empaquetado futuro combina el build de Vite y el backend de Electron en un instalador de Windows. La aplicación distribuida debe arrancar sin servidor de desarrollo y funcionar offline. La herramienta de empaquetado se define en la fase de distribución.
