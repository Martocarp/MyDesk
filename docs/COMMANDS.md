# Comandos de trabajo

Estos comandos son convenciones de conversación. Los parámetros se escriben sin corchetes. Una solicitud directa y clara también puede indicar una tarea, incluidos los cambios mínimos.

## `!iniciar [duración] [objetivo]`

Retoma trabajo aprobado. Ambos parámetros son opcionales. La duración orienta la planificación.

**Ejemplos** `!iniciar`, `!iniciar 2h`, `!iniciar inventario`, `!iniciar 2h configurar SQLite`.

**Permitido**

1. Leer `AGENTS.md` si todavía no está cargado. Consultar el resumen de `PROGRESS.md`.
2. Identificar la tarea aprobada y revisar el estado de Git.
3. Usar la rama correspondiente o crear una si hace falta y es seguro.
4. Ejecutar la tarea y las verificaciones pertinentes.
5. Si falta una tarea aprobada, proponerla y esperar autorización.

**Prohibido** iniciar una tarea sin aprobación, crear una rama por rutina o ampliar el alcance por la duración indicada.

## `!finalizar [observación]`

Cierra la jornada. La observación es opcional.

**Ejemplos** `!finalizar`, `!finalizar quedó pendiente probar la restauración`.

**Permitido**

1. Revisar cambios, resultados, errores pendientes y verificaciones pertinentes.
2. Actualizar `PROGRESS.md` y, si cambió el estado de una tarea, `ROADMAP.md`.
3. Revisar el estado de Git y el diff. Preparar únicamente archivos de la tarea.
4. Crear un commit local si corresponde y es seguro. Agrupar retoques relacionados.
5. Registrar el último commit, identificar la próxima tarea y recomendar un nivel con su motivo. Usar una recomendación provisional si falta definir la tarea.

Si el resumen queda incluido en el mismo commit de cierre, identificá ese commit por su asunto y comunicá su hash en el cierre, o registrá el hash en una actualización posterior del resumen.

**Prohibido** hacer push o merge, declarar resuelta una falla crítica pendiente, incluir archivos ajenos o crear un commit vacío.

## Consulta, implementación y Git

| Comando | Propósito y parámetros | Ejemplo | Permitido | Prohibido |
| --- | --- | --- | --- | --- |
| `!estado` | Consultar el estado, sin parámetros. | `!estado` | Mostrar fase, rama, último avance, próxima tarea y bloqueos. | Cambiar archivos o tareas. |
| `!continuar` | Retomar la tarea aprobada, sin parámetros. | `!continuar` | Recuperar el contexto pendiente y avanzar desde allí. | Reiniciar el análisis sin necesidad o empezar otra tarea. |
| `!pendientes [módulo]` | Listar pendientes. Módulo opcional. | `!pendientes caja` | Consultar pendientes generales o del módulo indicado. | Implementar o cambiar su estado. |
| `!idea [descripción]` | Registrar una propuesta. Descripción obligatoria. | `!idea agregar importación desde CSV` | Agregar la propuesta a `IDEAS.md` como pendiente. | Implementarla o registrarla como decisión aprobada. |
| `!planificar [objetivo]` | Analizar una implementación. Objetivo obligatorio. | `!planificar migraciones SQLite` | Detallar pasos, dependencias, riesgos y criterios de aceptación. | Escribir código o iniciar la implementación. |
| `!implementar [objetivo]` | Implementar la tarea indicada. Objetivo obligatorio. | `!implementar la ventana inicial` | Editar y probar lo necesario con contexto proporcional. | Agregar funcionalidades ajenas o alterar una decisión funcional sin aprobación. |
| `!bug [descripción]` | Investigar un error. Descripción obligatoria. | `!bug el carrito se pierde al cerrar` | Buscar primero la causa localizada y reportar hallazgos. Corregir si el usuario lo pide. | Revisar toda la app sin evidencia de impacto transversal. |
| `!revisar [archivo o módulo]` | Revisar código. Alcance obligatorio. | `!revisar BACKEND/preload.cjs` | Informar hallazgos y pruebas faltantes. | Modificar código. |
| `!simplificar [archivo o módulo]` | Reducir complejidad. Alcance obligatorio. | `!simplificar inventario` | Refactorizar y verificar que se preserve el comportamiento. | Cambiar reglas comerciales o ampliar el alcance. |
| `!explicar [tema]` | Explicar una tecnología, función, archivo o flujo. Tema obligatorio. | `!explicar IPC` | Leer lo pertinente y explicarlo en términos accesibles. | Modificar el proyecto como parte de la explicación. |
| `!test [módulo]` | Ejecutar pruebas pertinentes. Módulo obligatorio. | `!test caja` | Usar datos de prueba y reportar resultados. | Usar datos comerciales reales o correr suites ajenas sin motivo. |
| `!seguridad [módulo]` | Revisar seguridad. Módulo obligatorio. | `!seguridad IPC` | Evaluar validaciones, permisos, exposición de datos y riesgos. | Exponer secretos o cambiar configuraciones por iniciativa propia. |
| `!commit [mensaje]` | Crear un commit local. Mensaje opcional. | `!commit docs: registrar decisiones iniciales` | Revisar diff, archivos y verificaciones antes de confirmar. | Incluir cambios ajenos, datos privados, commits vacíos o hacer push. |
| `!push` | Gestionar una publicación, sin parámetros. | `!push` | Identificar la rama y el remoto y pedir confirmación específica del destino. | Publicar antes de recibir confirmación explícita. |
| `!semanal` | Resumir avances y prioridades, sin parámetros. | `!semanal` | Consultar progreso, roadmap e historial pertinente para resumir la semana. | Inventar avances o cambiar prioridades aprobadas. |
| `!seo [objetivo]` | Reservado para proyectos web futuros. Objetivo requerido al usarlo allí. | `!seo revisar títulos de una landing` | Indicar que queda fuera de MyDesk V1. | Aplicar cambios SEO en MyDesk V1. |
| `!ayuda` | Mostrar este machete, sin parámetros. | `!ayuda` | Presentar los comandos y su uso. | Ejecutar un comando solo por aparecer en el catálogo. |
