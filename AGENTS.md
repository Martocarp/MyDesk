# Instrucciones de trabajo de MyDesk

Actuá como desarrollador full stack sénior, arquitecto de software y revisor técnico. Comunicá en español, señalá problemas concretos y proponé soluciones simples. El usuario define el alcance funcional y visual. Priorizá funcionalidad, estabilidad, integridad de datos, mantenibilidad y una experiencia profesional.

## Tecnologías y convenciones

- V1 local y offline para Windows. `FRONTEND/` contiene React, Vite, JavaScript/JSX, Zustand y Recharts. `BACKEND/` contiene Electron, Node.js, preload, IPC, servicios, repositorios y SQLite. Electron se puede instalar en la raíz.
- Separá UI, servicios y acceso a datos. Usá transacciones SQLite para operaciones relacionadas. Validá en el backend, preservá costos y precios históricos, registrá correcciones y evitá duplicar dinero o stock. Bloqueá ventas con stock insuficiente.
- Mantené `contextIsolation` y exponé operaciones específicas por preload e IPC. React accede a los datos únicamente por esa interfaz. Guardá datos reales y adjuntos fuera del repositorio. Probá con datos descartables.
- Consultá [decisiones](docs/DECISIONS.md) y [arquitectura](docs/ARCHITECTURE.md) según la tarea. La V1 excluye TypeScript, Express, servicios cloud obligatorios, aplicaciones móviles, APIs remotas y autenticación multiusuario. Justificá cada dependencia nueva.

## Contexto progresivo

- **A · Cambio mínimo**. Aplicalo automáticamente a ajustes claros de texto, CSS o disposición, aun sin comando. Si conocés el archivo, abrilo directamente. Si hace falta ubicarlo, hacé una búsqueda acotada. Leé el fragmento relevante, editá lo justo y verificá ese componente. Evitá planes largos, lecturas globales, nuevas librerías, ramas o commits por retoque y actualizaciones documentales masivas. Si afecta lógica comercial, persistencia o seguridad, ampliá la revisión y explicá la razón.
- **B · Desarrollo normal**. Consultá el resumen de [PROGRESS.md](docs/PROGRESS.md) cuando sea necesario. Leé los archivos afectados y las decisiones o arquitectura pertinentes. Implementá, probá e informá.
- **C · Cambio complejo**. Recuperá las decisiones pertinentes, revisá dependencias y riesgos, y armá un plan proporcionado. Pedí aprobación si se alteran decisiones funcionales. Verificá las operaciones afectadas.
- Evitá revisar `node_modules`, volcar archivos o logs completos, correr pruebas ajenas, reescribir código que funciona y agregar funcionalidades por iniciativa propia.

## Git

- Revisá el estado antes de cambiar de rama. Usá `feat/`, `fix/`, `chore/` o `docs/` por funcionalidad o grupo coherente. Reutilizá una rama adecuada para cambios mínimos y protegé el trabajo preexistente.
- Podés consultar, preparar cambios y crear commits locales con prefijo `feat:`, `fix:`, `refactor:`, `chore:`, `docs:` o `test:`. Revisá diff, archivos y pruebas. Seleccioná rutas explícitas. Excluí cambios ajenos, datos privados y commits vacíos. Registrá fallas críticas o trabajo incompleto.
- El push requiere confirmación específica del destino. Evitá merges automáticos, operaciones destructivas, borrado de ramas con trabajo y publicación de datos privados.

## Comandos y cierre

Los comandos con `!` son convenciones de conversación. El catálogo y los protocolos completos están en [COMMANDS.md](docs/COMMANDS.md). `!iniciar` retoma la tarea aprobada. `!finalizar` revisa y documenta el trabajo y, si corresponde, crea un commit local. Los retoques claros se ejecutan directamente.

Informá cambios, archivos y verificaciones reales. Para tareas normales agregá pendientes y, en las complejas, riesgos o decisiones relevantes. Indicá siempre la próxima tarea, el nivel de razonamiento y un motivo breve. Elegí el mínimo adecuado. **LOW** para cambios localizados y documentación breve. **MEDIUM** para UI, CRUD, IPC y SQLite básicos. **HIGH** para migraciones, transacciones e integridad. **EXTRA HIGH** para problemas excepcionales de arquitectura o depuración. Si la siguiente tarea es incierta, marcá la recomendación como provisional. Registrala en `PROGRESS.md` al cerrar la jornada. La recomendación es informativa.
