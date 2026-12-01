# Progreso de MyDesk

## Resumen operativo · 30 de noviembre de 2026

| Campo | Estado |
| --- | --- |
| Fase actual | Fase 2. Persistencia, configuración inicial y acceso local implementados. |
| Rama activa | `feat/base-escritorio`. |
| Tarea aprobada | Implementar configuración inicial y acceso a MyDesk. Completa. |
| Última tarea | Unificar `npm run dev` en la raíz y el frontend para abrir la ventana de Electron. La página en el navegador indica cómo iniciar la aplicación de escritorio. |
| Archivos modificados | `BACKEND/` (lanzador, proceso principal, preload, base de datos y acceso), `FRONTEND/MyDesk/` (inicio, asistente, estilos y configuración), `package.json`, `.gitignore`, `AGENTS.md` y `docs/`. |
| Pruebas realizadas | Lint, sintaxis y build. Flujos Electron con perfiles descartables para configuración, confirmación, acceso correcto e incorrecto, persistencia, color, logo y protección IPC. Ventana de MyDesk verificada en Windows al ejecutar `npm run dev` desde el frontend. |
| Bloqueos | Ninguno. |
| Próxima tarea | Permitir cambiar el tema desde Configuración después de ingresar, cuando se indique. |
| Razonamiento recomendado | **GPT-6.2 Sol · MEDIUM**. Requiere reutilizar los temas y agregar una operación IPC protegida y persistente. |
| Último commit | `feat: preparar MyDesk de escritorio con acceso local` (commit que incluye este resumen). |

## Base verificada

- Electron `45.5.0` incluye `node:sqlite`. La migración 1 crea la tabla del comercio en `mydesk.sqlite`, bajo `app.getPath('userData')`. Desarrollo usa el perfil `MyDesk Dev`. En pruebas se puede indicar `--user-data-dir`.
- La sesión se mantiene en memoria y la contraseña se procesa con `scrypt` y una sal aleatoria. El logo se valida como PNG o JPG y se guarda como PNG normalizado en la misma fila del comercio.
- El build carga desde `mydesk://app/`. Los módulos comerciales, el Dashboard estadístico y la recuperación de acceso siguen pendientes.
