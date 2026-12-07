# Roadmap de MyDesk V1.0.0

El desarrollo funcional de V1 está finalizado y las nuevas funcionalidades están congeladas. El alcance aprobado está en [DECISIONS.md](DECISIONS.md) y la evidencia de cada etapa se registra en [PROGRESS.md](PROGRESS.md).

| Orden | Etapa | Estado | Criterio de cierre |
| --- | --- | --- | --- |
| 1 | Desarrollo funcional | Finalizado | Flujos de negocio implementados y alcance de V1 congelado. |
| 2 | Correcciones de auditoría | Verificadas con riesgos residuales documentados | Comprobar MD-01 a MD-13 con perfiles descartables y registrar correcciones, limitaciones y evidencia. |
| 3 | Pulido estético y UI/UX | En verificación | Revisar coherencia visual, navegación y adaptación a tamaños de ventana, preservando los flujos aprobados. |
| 4 | Testing integral final | Pendiente | Tras aprobar el pulido, verificar flujos de principio a fin, persistencia, migraciones y restauración con perfiles aislados. |
| 5 | Publicación en GitHub y distribución de MyDesk V1.0.0 | Pendiente | Con la aprobación correspondiente, publicar la versión y crear y verificar el instalador de Windows. Probar instalación offline y actualización con datos y adjuntos existentes. |

La internacionalización ES/EN se incorporó con autorización antes del pulido. Su verificación se registra en [PROGRESS.md](PROGRESS.md).

Eliminar negocio fue el último cambio funcional autorizado antes del pulido. El testing integral final requiere la aprobación del resultado visual.

## Funcionalidades postergadas

El cifrado completo de SQLite, las devoluciones comerciales avanzadas, el control físico masivo de inventario y las funcionalidades de V2 se retoman fuera del cierre de V1.0.0.
