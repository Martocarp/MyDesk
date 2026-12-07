# MyDesk V1 — Internacionalización ES/EN

## !continuar — Integrar traducciones

Usá `es.json`, `en.json` y `translation-map.json` adjuntos. Los diccionarios contienen claves planas con puntos: configurá `keySeparator: false` si usás i18next. El mapa relaciona cada clave con archivos, líneas y expresiones del ZIP original. Revisá las referencias si el código cambió; no hagas reemplazos globales ciegos.

- Incorporar ES / EN en el sidebar o Configuración y también permitir elegir idioma antes del login. Español predeterminado; cambio instantáneo, persistente después de cerrar sesión y reiniciar. Usar recursos locales, sin servicios externos.
- Traducir interfaz, accesibilidad, placeholders, estados, errores, notificaciones, gráficos, tickets, PDF, diálogos nativos y textos de arranque. Compartir diccionarios entre procesos de forma segura; no ampliar privilegios del bridge. Usar códigos de error estables y parámetros para mensajes IPC, manteniendo compatibilidad con los contratos existentes. Las variables `{{v1}}`, `{{v2}}`, etc. corresponden a expresiones originales indicadas en el mapa. Traducir frases completas y plurales cuando se construyan por fragmentos.
- No traducir nombres ingresados por usuarios ni modificar identificadores, enums, SQL, datos históricos, migraciones, claves internas o reglas comerciales. Localizar etiquetas predefinidas como COMBOS, UNITARIO y métodos de pago únicamente en presentación y por identidad estable; no cambiar nombres personalizados ni snapshots. Mantener el asunto de soporte acordado y el destinatario. Revisar textos de movimientos generados históricamente sin reescribir registros.
- Mantener ARS, zona horaria, formato monetario/entrada decimal argentina y precisión actual; idioma no equivale a moneda. Actualizar `lang` de HTML y PDFs. Mantener el escape HTML, validación de adjuntos y seguridad de Electron.
- Completar cualquier texto omitido en ambos diccionarios, conservar paridad de claves y comprobar que las traducciones encajen sin truncarse. No rediseñar ni cambiar cálculos, saldos, stock o lógica de negocio. No instalar dependencias innecesarias.
- Ejecutar en una única intervención las pruebas de regresión, lint, build y recorridos en ambos idiomas con perfiles aislados. Verificar inicio/login/recuperación, Inventario/Combos, Ventas/Deudores, Compras/Proveedores, Caja/Traslados, Historial, Dashboard, Configuración, PDF y respaldos. Probar cambiar idioma con formularios abiertos, sin perder datos, carrito ni filtros. Verificar persistencia y ausencia de claves sin resolver.
- Actualizar documentación. Informar cobertura, archivos modificados, resultados y textos pendientes. No ejecutar !finalizar, commit, push ni merge. No avanzar a publicación sin aprobación.

## Notas del catálogo

Extracción estática del ZIP `MyDesk(2).zip` con el AST de TypeScript para JSX, literales y plantillas JavaScript; revisión manual y traducción al inglés. Incluye etiquetas HTML de órdenes de compra y algunos valores predefinidos SQL identificados por separado. Los archivos compilados, pruebas, documentación, dependencias, clases CSS, SQL y nombres de código no son objetivos de traducción. El mapa conserva las expresiones originales para evitar ambigüedades. `review.json` muestra los candidatos evidentes excluidos por ser marca o comando.

El catálogo es material de integración, no una implementación ni garantía de cobertura de ejecución. Los textos concatenados, plurales, nombres predefinidos y mensajes nativos requieren revisión contextual. Las claves derivadas de textos ingleses son identificadores de traducción; pueden simplificarse si se cambian consistentemente en ambos diccionarios y en el mapa. Las líneas corresponden al ZIP entregado, no a versiones posteriores.
