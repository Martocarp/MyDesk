# MyDesk V1 — Documentación funcional y técnica

**Sistema de gestión comercial de escritorio, local y offline-first**  
**Repositorio:** [Martocarp/MyDesk](https://github.com/Martocarp/MyDesk)  
**Versión declarada en el proyecto:** 1.0.0  
**Fecha de documentación:** 7 de diciembre de 2026

> **Alcance de esta documentación.** Se tomó como base el código y los documentos de la rama pública `main`, revisión `cdc62e527b3595053273aa16b4c177e173f3c395`, y las decisiones posteriores comunicadas por el responsable del proyecto. La rama pública contiene el cierre de auditoría del 5 de diciembre. La internacionalización ES/EN y la eliminación completa del negocio fueron aprobadas posteriormente mediante pruebas del usuario, pero sus cambios todavía no se encuentran en la revisión pública consultada. El pulido visual, las mediciones de rendimiento, el testing definitivo y la distribución no se consideran verificados. Este documento no sustituye una auditoría ejecutada sobre el software.

## Índice

1. [Descripción y objetivos](#1-descripción-y-objetivos)
2. [Alcance y principios](#2-alcance-y-principios)
3. [Tecnologías](#3-tecnologías)
4. [Arquitectura de software](#4-arquitectura-de-software)
5. [Estructura del repositorio](#5-estructura-del-repositorio)
6. [Persistencia y modelo de datos](#6-persistencia-y-modelo-de-datos)
7. [Módulos funcionales](#7-módulos-funcionales)
8. [Reglas comerciales e integridad](#8-reglas-comerciales-e-integridad)
9. [Seguridad y recuperación](#9-seguridad-y-recuperación)
10. [Respaldos y continuidad](#10-respaldos-y-continuidad)
11. [Interfaz e internacionalización](#11-interfaz-e-internacionalización)
12. [Rendimiento](#12-rendimiento)
13. [Testing y auditoría](#13-testing-y-auditoría)
14. [Ejecución en desarrollo y producción](#14-ejecución-en-desarrollo-y-producción)
15. [Metodología de desarrollo](#15-metodología-de-desarrollo)
16. [Estado, limitaciones y evolución](#16-estado-limitaciones-y-evolución)
17. [Resumen para portfolio](#17-resumen-para-portfolio)
18. [Referencias del proyecto](#18-referencias-del-proyecto)

## 1. Descripción y objetivos

MyDesk es una aplicación de escritorio orientada a pequeños y medianos comercios que necesitan administrar productos, ventas, compras, proveedores, cuentas pendientes y movimientos de dinero desde un único sistema. Su objetivo es reunir la información operativa y financiera del negocio sin depender de un servidor externo, una suscripción a una plataforma cloud ni una conexión permanente a Internet.

La aplicación combina un punto de venta (POS, *Point of Sale*) con gestión de inventario y herramientas de administración comercial. No pretende ser un sistema contable o fiscal integral: organiza el registro interno de las operaciones, facilita su consulta histórica y ofrece indicadores para tomar decisiones.

### Objetivos funcionales

- Conocer las existencias, costos, precios y márgenes de los productos.
- Registrar ventas al contado, mixtas y a crédito, con control del stock.
- Administrar fondos físicos y virtuales, aperturas, cierres y arqueos de caja.
- Organizar pedidos a proveedores y recepciones parciales de mercadería.
- Calcular costos de adquisición mediante promedio ponderado, incluyendo fletes.
- Conservar la trazabilidad de operaciones comerciales y documentos asociados.
- Visualizar resultados y alertas en un dashboard con filtros temporales.
- Proteger el acceso y permitir respaldar y recuperar los datos del comercio.

## 2. Alcance y principios

| Dimensión | Decisión de V1 |
| --- | --- |
| Plataforma | Escritorio Windows. |
| Modelo de uso | Un comercio por perfil local, con un acceso administrador. |
| Conectividad | Operación comercial offline; sin backend remoto obligatorio. |
| Datos | SQLite local, fuera del repositorio y de los archivos de instalación. |
| Moneda | Pesos argentinos (ARS). |
| Interfaz | Clara, compacta, con color principal configurable. |
| Historial | Conservar registros y valores históricos ante cambios del catálogo. |
| Integridad | Validar en el backend y agrupar escrituras relacionadas en transacciones. |
| Evolución | Cerrar V1 antes de incorporar arquitectura multiusuario o en red. |

**Offline-first** significa que las operaciones principales no requieren Internet. No significa que instalar dependencias, descargar el programa, enviar un correo de asistencia o publicar una actualización pueda realizarse sin conectividad.

Una instancia no equivale a una cuenta cloud. Instalar MyDesk en otra computadora no sincroniza automáticamente el negocio: cada instalación usa su almacenamiento local, salvo que se transfiera un respaldo mediante el procedimiento previsto.

## 3. Tecnologías

Las versiones siguientes corresponden a los manifiestos de la revisión pública consultada; los rangos con `^` no representan necesariamente la versión exacta instalada en todos los entornos.

| Tecnología | Versión declarada | Función |
| --- | --- | --- |
| JavaScript | — | Lenguaje del frontend y backend. |
| Electron | 45.6.1 | Aplicación nativa de escritorio basada en Chromium y Node.js. |
| Node.js | Runtime integrado en Electron; Node externo para herramientas | Acceso al sistema de archivos, criptografía, SQLite, procesos y workers. |
| React / React DOM | ^19.3.1 | Componentes, estado, renderizado y gestión de eventos de la interfaz. |
| Vite | ^8.4.0 | Servidor de desarrollo y compilación del frontend. |
| SQLite | `node:sqlite` (`DatabaseSync`) | Base de datos relacional embebida. |
| Recharts | 3.11.0 | Visualización de estadísticas mediante componentes gráficos de React. |
| CSS | — | Estilos, diseño, distribución y adaptación de pantallas. |
| qpdf en WebAssembly | `@soulehshaikh99/qpdf-wasm` 0.4.1 | Validación estructural de documentos PDF; motor qpdf 12.4.2 según el informe de cierre. |
| ESLint | ^10.15.0 | Análisis estático del frontend. |
| `node:test` | Integrado en Node.js | Pruebas automatizadas de servicios, seguridad e integridad. |
| Git y GitHub | — | Control de versiones, ramas, documentación y alojamiento del código. |

### Decisiones tecnológicas

- **Electron en lugar de una web remota:** permite distribuir una experiencia de escritorio y aprovechar tecnologías web sin montar una infraestructura de servidores.
- **SQLite en lugar de MySQL:** evita instalar y administrar un motor de base de datos separado. Es apropiado para el modelo local de una sola computadora.
- **IPC en lugar de Express/HTTP:** la interfaz y el backend se ejecutan dentro de la aplicación y se comunican mediante el puente de Electron. V1 no necesita una API REST expuesta por red.
- **JavaScript en lugar de TypeScript:** mantiene la implementación dentro del stack elegido para V1.
- **Estado de React:** `App.jsx` utiliza `useState`, `useEffect`, `lazy` y `Suspense`. Zustand fue una alternativa contemplada durante el diseño, pero no figura en las dependencias de la revisión pública. El carrito persistente se guarda en SQLite; no debe atribuirse esa persistencia a Zustand.
- **WebAssembly:** permite ejecutar el motor de inspección de PDF dentro del entorno local sin depender de un servicio de validación externo.

## 4. Arquitectura de software

MyDesk separa la presentación, la comunicación entre procesos, las reglas comerciales y el acceso a datos. Es una arquitectura modular dentro de una aplicación de escritorio, no una arquitectura de microservicios.

```mermaid
flowchart TD
    U[Usuario] --> R[Renderer: React + CSS]
    R --> P[Preload: window.mydesk]
    P --> I[Proceso principal: IPC]
    I --> A[Autenticación y validación]
    A --> S[Servicios de negocio]
    S --> Q[Repositorios]
    Q --> D[(SQLite local)]
    S --> W[Workers: Dashboard y PDF]
    D --> B[Respaldos SQLite]
```

### 4.1 Renderer o frontend

Chromium renderiza la aplicación React. Las páginas administran formularios, navegación, filtros, selección de productos, estados de carga y presentación de resultados. El frontend puede calcular una previsualización, pero no tiene autoridad para confirmar saldos, modificar stock o autenticar usuarios por su cuenta.

### 4.2 Proceso principal o backend

`BACKEND/main.cjs` crea la ventana, abre la base, registra los módulos IPC y configura el entorno de ejecución. El proceso principal tiene acceso a recursos de Node.js y del sistema operativo. Es la frontera que aplica las reglas comerciales, comprueba los permisos y coordina operaciones persistentes.

### 4.3 Preload e IPC

IPC (*Inter-Process Communication*) conecta el renderer con el proceso principal sin exponer acceso general a Node.js en la interfaz. `preload.cjs` usa `contextBridge.exposeInMainWorld` para publicar métodos concretos bajo `window.mydesk` y `ipcRenderer.invoke` para solicitar operaciones.

Ejemplo real de correspondencia entre capas:

| Capa | Identificador |
| --- | --- |
| Frontend | `window.mydesk.checkout(input)` |
| Preload | `ipcRenderer.invoke('sales:checkout', input)` |
| Controlador IPC | `BACKEND/ipc/sales-ipc.cjs` |
| Servicio | `BACKEND/services/sales-service.cjs` |
| Repositorio | `BACKEND/repositories/sales-repository.cjs` |
| Persistencia | SQLite, dentro de las transacciones correspondientes. |

### 4.4 Servicios, repositorios y validadores

Los servicios coordinan reglas que involucran varios registros, por ejemplo una venta que crea un ticket, descuenta inventario y registra cobros. Los repositorios concentran consultas y escrituras SQL. Los validadores controlan entradas, cantidades, importes y documentos; las utilidades encapsulan formatos monetarios, fechas locales y claves de operaciones.

### 4.5 Ejemplo de flujo: confirmar una venta

```mermaid
sequenceDiagram
    actor U as Usuario
    participant R as React
    participant P as Preload
    participant I as IPC
    participant S as Servicio de ventas
    participant D as SQLite
    U->>R: Confirmar carrito y pagos
    R->>P: checkout(input)
    P->>I: sales:checkout
    I->>I: Validar origen y sesión
    I->>S: Procesar solicitud
    S->>D: Validar y escribir dentro de transacción
    alt Operación válida
        D-->>S: Commit y resultado
        S-->>R: Venta confirmada
        R-->>U: Ticket en Historial
    else Operación inválida
        D-->>S: Rechazo o rollback
        S-->>R: Error controlado
        R-->>U: Informar sin confirmar venta
    end
```

El diagrama es una representación del flujo lógico; omite detalles de implementación, como la validación previa de adjuntos y los repositorios intermedios.

## 5. Estructura del repositorio

Árbol resumido de las rutas reales publicadas:

```text
MyDesk/
├── AGENTS.md
├── .gitignore
├── package.json
├── package-lock.json
├── BACKEND/
│   ├── main.cjs
│   ├── preload.cjs
│   ├── launch.mjs
│   ├── database/
│   ├── migrations/
│   ├── ipc/
│   ├── repositories/
│   ├── services/
│   ├── security/
│   ├── validators/
│   ├── utils/
│   └── tests/
├── FRONTEND/
│   └── MyDesk/
│       ├── package.json
│       ├── vite.config.js
│       ├── eslint.config.js
│       ├── index.html
│       ├── public/
│       └── src/
│           ├── main.jsx
│           ├── App.jsx
│           ├── pages/
│           ├── components/
│           ├── hooks/
│           ├── services/
│           ├── validators/
│           ├── utils/
│           ├── styles/
│           └── assets/
└── docs/
    ├── ARCHITECTURE.md
    ├── DECISIONS.md
    ├── ROADMAP.md
    ├── PROGRESS.md
    ├── COMMANDS.md
    └── IDEAS.md
```

La raíz contiene la configuración general y las dependencias de Electron y qpdf; no existe un `package.json` independiente en `BACKEND/` en la revisión examinada. `FRONTEND/MyDesk/` posee su propio manifiesto y dependencias.

Los módulos `.cjs` usan CommonJS; `launch.mjs` emplea módulos ES y el proyecto Vite utiliza `import`/`export`. La separación refleja las responsabilidades de ejecución, no servidores independientes.

## 6. Persistencia y modelo de datos

### 6.1 Ubicación y ciclo de vida

La base se denomina `mydesk.sqlite` y reside bajo `app.getPath('userData')`. El entorno de desarrollo usa un perfil `MyDesk Dev`; se puede indicar otro perfil mediante `--user-data-dir` para ejecutar pruebas aisladas. Los datos no deben guardarse dentro del directorio del repositorio ni depender de la ubicación de instalación.

Los logos y comprobantes se guardan como BLOB (datos binarios) dentro de SQLite. Esta decisión facilita incluirlos en una instantánea coherente de respaldo. No se debe documentar un directorio de adjuntos independiente como almacenamiento principal del código publicado.

### 6.2 Modelo lógico

| Entidad o grupo | Responsabilidad |
| --- | --- |
| Comercio (`business`) | Identidad, rubro, tema, logo, credenciales y configuración. |
| Categorías, productos, presentaciones y formatos | Catálogo, identificadores, existencias, costos y precios. |
| Movimientos y correcciones de inventario | Trazabilidad de ajustes, reposiciones y ventas. |
| Combos y composiciones | Relación entre el artículo comercial y sus componentes físicos. |
| Ventas y líneas (`sales`, `sale_lines`) | Operación comercial y valores históricos de productos. |
| Pagos (`sale_payments`) | Cobros, formas de pago, recargos y saldos asociados. |
| Documentos (`sale_documents`) | Archivos vinculados al ticket. |
| Formas de pago (`payment_methods`) | Catálogo configurable de medios y recargos. |
| Capital (`business_capital`) | Declaración inicial de fondos. |
| Sesiones y movimientos (`cash_sessions`, `cash_movements`) | Aperturas, cierres, arqueos y flujos financieros. |
| Proveedores, pedidos, recepciones y pagos | Compras, obligaciones, ingreso físico y eventos históricos. |
| Solicitudes comerciales | Claves y huellas de operación para controlar reintentos. |

El siguiente diagrama representa las relaciones de negocio de forma conceptual; no es una reproducción literal del esquema SQL ni una lista exhaustiva de tablas.

```mermaid
erDiagram
    CATEGORIA ||--o{ PRODUCTO : agrupa
    PRODUCTO ||--o{ PRESENTACION : identifica
    PRESENTACION ||--o{ MOVIMIENTO_INVENTARIO : registra
    COMBO ||--|{ COMPONENTE_COMBO : contiene
    PRESENTACION ||--o{ COMPONENTE_COMBO : integra
    VENTA ||--|{ LINEA_VENTA : contiene
    PRESENTACION ||--o{ LINEA_VENTA : referencia
    VENTA ||--o{ COBRO : recibe
    VENTA ||--o{ DOCUMENTO : adjunta
    FORMA_PAGO ||--o{ COBRO : clasifica
    SESION_CAJA ||--o{ MOVIMIENTO_CAJA : registra
    PROVEEDOR ||--o{ PEDIDO : suministra
    PEDIDO ||--|{ LINEA_PEDIDO : contiene
    PEDIDO ||--o{ RECEPCION : recibe
    PEDIDO ||--o{ PAGO_COMPRA : liquida
```

### 6.3 Migraciones y restricciones

El motor de migraciones mantiene `PRAGMA user_version`, habilita claves foráneas, usa transacciones y rechaza bases de una versión posterior no compatible. El esquema publicado llega a la migración 17. Entre sus cambios destacan:

| Migración | Aporte |
| --- | --- |
| 9–10 | Evolución de presentaciones y formatos, preservando IDs e historial. |
| 11 | Eliminación lógica mediante `deleted_at` e índices únicos parciales. |
| 12 | Catálogo de formas de pago y snapshots de recargos. |
| 13 | Capital, documentos de venta y marca histórica por línea. |
| 14 | Indicador persistente de inicialización de Caja. |
| 15 | Combos, composiciones y snapshots de sus componentes. |
| 16 | Compras, proveedores, recepciones, pagos y traslados. |
| 17 | Conciliación de fondos históricos, espera de login y control de reintentos comerciales. |

Las migraciones anteriores se conservan para actualizar bases existentes. Las restricciones `CHECK`, claves foráneas, índices y tablas `STRICT` complementan las validaciones del código.

## 7. Módulos funcionales

### 7.1 Acceso y configuración inicial

En la primera ejecución se registra el nombre del comercio, su rubro, contraseña y confirmación; también se elige el color principal y, opcionalmente, un logo. El sistema genera un código de recuperación que debe guardarse de manera segura. En ejecuciones posteriores se autentica el acceso local antes de abrir el espacio de trabajo.

El perfil del negocio puede actualizarse desde Configuración. El nombre MyDesk identifica al software, mientras que los datos y el logotipo identifican al comercio.

### 7.2 Inicio — Dashboard

El dashboard reúne información de ventas, dinero cobrado, ganancias brutas estimadas, costos y deudas. Permite consultar el mes corriente y períodos personalizados. Utiliza Recharts para visualizar datos que el backend obtiene de SQLite.

Incluye series de ventas, ingresos, formas de pago, rankings de productos y categorías, productos rentables y alertas de stock bajo, baja rotación y costos sin actualizar durante siete días. Las alertas de inventario actual no cambian de estado por seleccionar un mes histórico. Los informes pueden exportarse a PDF desde Inicio.

Los indicadores no son equivalentes: vender a crédito genera una venta devengada y una cuenta pendiente, pero no un ingreso de dinero hasta que exista un cobro real.

### 7.3 Inventario y nuevo producto

Cada presentación comercial nueva se registra como un producto independiente. No se requiere un sistema de variantes para dar de alta, por ejemplo, el mismo producto de 1 kg y de 2 kg. La estructura interna conserva las presentaciones antiguas y sus relaciones históricas.

| Campo | Función |
| --- | --- |
| Código/SKU | Identificación; se genera un código interno si se omite. |
| Nombre | Identificación comercial del artículo. |
| Marca | Dato opcional y buscable. |
| Costo | Valor unitario de adquisición o costo ponderado. |
| Precio | Valor unitario de venta. |
| Margen (%) | Rentabilidad bruta sobre el precio de venta. |
| Stock | Cantidad disponible. |
| Stock mínimo | Umbral para alertas. |
| Categoría | Agrupación del catálogo. |
| Formato y referencia | Presentación comercial, como 1 KG o 30 SERVICIOS. |

Inventario permite buscar, filtrar, crear, editar, desactivar y eliminar registros. Los ajustes de stock/costo y reposiciones guardan un motivo. La cantidad del stock es independiente de la referencia del envase y admite la precisión prevista para productos fraccionables.

**Estados del catálogo:** activo (operativo), inactivo (retirado temporalmente) y eliminado (retirado definitivamente de la interfaz operativa). Una categoría inactiva bloquea operaciones de sus productos. Eliminar una categoría retira sus productos asociados en una transacción. Los registros históricos no se borran por eliminar un artículo.

### 7.4 Combos

Un combo agrupa al menos dos unidades de productos, que pueden ser iguales. Se crea una categoría administrada para combos cuando corresponde. El descuento puede ser fijo o porcentual.

El combo no tiene existencias físicas independientes: la disponibilidad depende del stock de sus componentes. Si incluye dos unidades de A y una de B, con A = 10 y B = 3, se pueden vender como máximo tres combos (si no hay otras líneas del carrito que consuman esos productos).

El precio se guarda al confirmar la creación o edición. El costo y el margen se calculan con los datos actuales de sus componentes. Si el precio queda por debajo del costo, se muestra una advertencia; no se cambia automáticamente el precio elegido. La venta conserva una copia histórica de la composición y sus importes.

### 7.5 Ventas y tickets

El operador busca productos y combos, los agrega al carrito, modifica cantidades, aplica descuentos globales y registra una nota si corresponde. El carrito se puede recuperar tras reiniciar gracias a su persistencia en SQLite.

Una venta puede quedar totalmente pagada, parcialmente pagada o pendiente. El backend verifica disponibilidad, precios, descuentos, cobros y el estado de Caja antes de confirmar. Se registra la entrega de mercadería una sola vez; los cobros posteriores no vuelven a disminuir el stock.

Los tickets se consultan en Historial. Se guardan los valores comerciales y datos históricos de las líneas para que un cambio futuro del catálogo no altere la venta. Los documentos se pueden agregar durante el registro o posteriormente desde el detalle.

MyDesk registra operaciones internas: el ticket no debe presentarse como una factura fiscal autorizada. En la revisión pública no se encuentra una integración de facturación electrónica ni emisión individual de tickets en PDF como función aprobada.

### 7.6 Formas de pago y recargos

Desde Configuración se administran formas de pago con nombre y porcentaje de recargo. Efectivo permanece habilitado. Los medios se clasifican contablemente para Caja; los pagos por tarjeta sin acreditación comprobable se muestran por separado.

El recargo representa un importe adicional cobrado al cliente, no una comisión bancaria calculada sobre toda la venta. En un pago mixto se aplica solamente a la parte base correspondiente a esa forma de pago. Cada cobro conserva el nombre y la tasa del momento en que se registró.

### 7.7 Deudores

El módulo de Deudores forma parte de Ventas. Cada deuda se identifica por un nombre libre y se vincula a la venta que la originó. Permite consultar el importe pendiente y registrar pagos parciales o completos, incluyendo comprobantes. No constituye un CRM con fichas de clientes independientes.

Un cobro posterior reduce el capital pendiente por su importe base y registra el dinero realmente recibido en Caja. Un eventual recargo adicional no reduce por sí mismo el capital adeudado.

### 7.8 Caja

Caja administra dos conceptos diferentes:

- **Dinero total:** fondos disponibles registrados, suma de efectivo y saldo virtual. No incluye deudas pendientes ni tarjetas sin acreditación verificable.
- **Caja del día:** sesión operativa, apertura, movimientos, saldo teórico y arqueo. El arqueo compara exclusivamente el efectivo físico esperado con el contado.

En la primera visita se puede empezar desde cero o declarar capital en efectivo y virtual. La decisión se registra una sola vez, incluso si es cero. El capital no es una venta ni una ganancia.

La apertura asigna a una sesión un importe de efectivo que ya existe en el negocio. No crea dinero. Se permite una caja abierta a la vez. Los egresos requieren fondos disponibles y, para el efectivo, también saldo suficiente dentro de la sesión.

Al cerrar se registra el arqueo. Ante diferencias se solicita una observación obligatoria. Los cierres y movimientos se conservan en el historial sin fabricar movimientos compensatorios ficticios.

Los traslados entre efectivo y virtual requieren caja abierta y crean dos movimientos relacionados. Disminuye un saldo y aumenta el otro por el mismo importe, sin generar ventas, beneficios ni nuevos fondos. Los saldos son registros locales, no consultas a bancos o procesadores de pagos.

### 7.9 Compras y proveedores

El directorio organiza proveedores, historial de pedidos y obligaciones pendientes de mercadería o envíos. El pedido permite seleccionar productos individuales, definir cantidades y costos, y generar una orden de compra PDF que omite los precios.

La recepción física y el pago son procesos independientes. Un pedido puede estar pagado y aún no recibido, o recibido con deuda pendiente. Los pagos de mercadería cubren el saldo completo de esa obligación, aunque pueden combinar formas de pago; V1 no admite pagos parciales a proveedores.

La recepción admite entregas parciales, conserva las cantidades anteriores y actualiza stock únicamente por la mercadería ingresada. El costo de envío de cada recepción se distribuye por valor de mercadería (o por cantidad cuando todo es gratuito). Cada envío tiene su propia obligación de pago.

Antes de la primera recepción se puede editar un pedido dejando constancia de la nueva versión. Si una modificación o cancelación genera diferencias respecto de lo abonado, se identifica un saldo a pagar o un reintegro pendiente. El reintegro se registra cuando se recibe efectivamente. Finalizar un pedido incompleto cancela únicamente las cantidades todavía pendientes.

### 7.10 Historial

Historial es una sección de navegación independiente, con tabla paginada y filtros combinables por período, cliente, ticket, estado y forma de pago. Los indicadores separan importes registrados, cobros y pendientes. El detalle se abre en un modal.

Una anulación exige motivo. La operación conserva el ticket, los pagos y la trazabilidad, repone el stock según los identificadores históricos y deja de mostrar la deuda como cobrable. Si se requiere regularizar dinero ya cobrado, esa obligación queda identificada; la anulación no debe simular un reintegro inexistente.

### 7.11 Configuración

Permite gestionar perfil, logo, tema, contraseña, medio preferido, catálogo de formas de pago, respaldos y cierre de sesión. El idioma y la zona de eliminación completa se incorporaron después de la revisión pública, según la confirmación del usuario.

**Eliminar negocio (implementación local aprobada; código no inspeccionado):** la funcionalidad acordada se ubica en Zona de peligro. Exige una primera advertencia con aceptación explícita y una segunda confirmación con contraseña y palabra `ELIMINAR` / `DELETE`. Su finalidad es reinicializar el negocio completo, no borrar una operación individual. Debe conservar archivos externos y preferencias globales como el idioma, evitar solicitudes simultáneas y regresar al alta de un nuevo negocio. Los detalles del mecanismo de borrado y sus pruebas deben actualizarse cuando se publique esa versión.

## 8. Reglas comerciales e integridad

### 8.1 Margen y costo

MyDesk utiliza margen sobre precio de venta, no recargo sobre costo (*markup*).

```text
Ganancia bruta unitaria = precio de venta − costo
Margen (%) = (precio de venta − costo) / precio de venta × 100
Precio para un margen objetivo m = costo / (1 − m/100)
```

Las fórmulas requieren denominadores válidos. Ejemplo: costo $10.000 y precio $15.000 producen $5.000 de ganancia bruta y margen de 33,33 %. Un markup del 50 % sobre el costo produce ese mismo precio, pero no un margen del 50 %.

### 8.2 Costo promedio ponderado

```text
Nuevo costo = (stock previo × costo previo + cantidad recibida × costo recibido)
              / (stock previo + cantidad recibida)
```

El costo recibido incluye el flete asignado. Ejemplo: 10 unidades a $1.000, más 5 a $1.600 y un flete de $1.000 asignado a esas 5 unidades. El ingreso cuesta $9.000 en total; el costo ponderado pasa a $19.000 / 15 = $1.266,67 por unidad, sujeto al redondeo del sistema. El precio de venta no cambia automáticamente ni se recalculan costos de ventas ya realizadas.

### 8.3 Prorrateo de envío

Si un pedido contiene mercadería por $80.000 de A y $20.000 de B y el flete es $10.000, se asignan $8.000 a A y $2.000 a B. El reparto conserva todos los centavos; no se distribuye por partes iguales salvo que el criterio de cantidades corresponda por tratarse de mercadería gratuita.

### 8.4 Pagos mixtos y deudas

Ejemplo de venta base de $100.000, sin descuento: $50.000 en efectivo y $50.000 mediante un medio con recargo de 5 %. El total cobrado es $102.500: $50.000 físicos y $52.500 en el medio elegido. El recargo no se aplica a la parte en efectivo.

Ejemplo de venta a crédito de $30.000: se cobran $10.000 inicialmente y quedan $20.000 pendientes. Un cobro posterior de $5.000 reduce el saldo a $15.000 sin volver a afectar el stock.

### 8.5 Fondos, sesiones y traslados

Ejemplo: capital inicial $500.000 (efectivo $200.000 y virtual $300.000). Abrir una sesión con $50.000 mantiene el total en $500.000. Trasladar $20.000 de virtual a efectivo, si la sesión y los saldos lo permiten, da $220.000 físicos y $280.000 virtuales, manteniendo el mismo total. Si se registra luego un egreso real de $10.000, el total desciende a $490.000.

### 8.6 Invariantes del sistema

- No permitir stock negativo ni egresos sin fondos suficientes.
- Las operaciones relacionadas se confirman o revierten juntas mediante transacciones.
- Preservar IDs, precios, costos, composiciones y condiciones históricas.
- Un producto recreado con el mismo código recibe un nuevo identificador; no hereda movimientos del artículo eliminado.
- Evitar duplicar ventas, cobros, traslados o movimientos cuando se reintenta una solicitud. Las claves y huellas de operación permiten detectar reintentos iguales o incompatibles.
- Mantener separados los datos actuales del catálogo y los snapshots históricos.
- Utilizar centavos enteros para dinero y unidades escaladas para cantidades fraccionarias; las agregaciones grandes usan enteros exactos (`BigInt`) y se serializan de forma segura cuando corresponde.
- Consultar períodos en fecha local, convertidos a intervalos UTC de fin exclusivo. Los límites incluyen los días completos elegidos por el usuario.

La eliminación voluntaria del negocio completo, incorporada posteriormente, es una excepción explícita al principio de conservación de registros. No modifica las reglas de anulación y baja de operaciones ordinarias.

## 9. Seguridad y recuperación

### 9.1 Credenciales y sesión

Las contraseñas y los códigos de recuperación se protegen mediante scrypt y sal aleatoria, no se almacenan en texto plano. El módulo `access-hash.cjs` deriva claves de 64 bytes con sal de 16 bytes y compara resultados con `timingSafeEqual`. Los parámetros publicados de scrypt son `N = 2^17`, `r = 8`, `p = 1`, con un límite de memoria configurado de 160 MiB. Ese límite no representa el consumo total de la aplicación.

El código de recuperación es alfanumérico de ocho caracteres, sensible a mayúsculas y de un solo uso. Restablecer el acceso cambia contraseña y código en forma atómica. Los intentos repetidos están limitados mediante un estado persistente; reiniciar el programa no debe eludir el bloqueo. Se prevé contacto voluntario de asistencia, no una contraseña maestra ni una puerta trasera.

El proceso principal mantiene la sesión en memoria y exige autenticación para operaciones protegidas.

### 9.2 Aislamiento de Electron

El código público configura `contextIsolation: true`, `nodeIntegration: false` y `sandbox: true` en la ventana. Restringe nuevas ventanas, navegación y permisos, utiliza una política CSP y limita los canales IPC al origen/frame permitido. El preload expone una API específica, no el acceso general a Node o SQLite.

### 9.3 Documentos y archivos

Se admiten PDF, PNG y JPG bajo los límites publicados: 5 MB por archivo y, para los documentos de ticket, 25 MB y 25 archivos por ticket. Se verifica la estructura de los documentos y las dimensiones de imágenes conforme al módulo validador.

La validación de PDF usa qpdf en un worker, con tiempo máximo y concurrencia limitada. Rechaza documentos truncados, dañados, con advertencias estructurales o que requieren contraseña. Los adjuntos históricos se preservan byte por byte.

La inspección estructural **no** certifica firma digital, procedencia, veracidad ni ausencia de contenido malicioso. La autorización del usuario y las comprobaciones de formato no convierten al archivo en una fuente confiable.

### 9.4 Límites de seguridad

SQLite, incluidos los BLOB y sus respaldos, no está cifrado por MyDesk en la revisión pública. La contraseña controla el acceso desde la aplicación, no el acceso directo al archivo por alguien con permisos suficientes en Windows. Se recomienda restringir el acceso al perfil y a las copias, y considerar cifrado de dispositivo del sistema operativo con adecuada custodia de claves. No se presenta el producto como invulnerable ni certificado por una auditoría externa.

## 10. Respaldos y continuidad

El sistema permite realizar respaldos manuales y automáticos diarios en una carpeta externa seleccionada. Usa instantáneas de SQLite que incluyen el contenido binario persistido, en lugar de copiar únicamente el archivo principal sin comprobar su coherencia.

La restauración trabaja con una copia temporal: comprueba integridad y esquema, migra si corresponde y concilia los registros comerciales. Antes de reemplazar la base activa conserva una copia de recuperación. La restauración se aplica en el siguiente inicio; un rechazo no debe alterar la base activa. El flujo de acceso invalida el código de recuperación de la copia restaurada y emite uno nuevo tras el ingreso correspondiente.

Guardar una copia en el mismo disco no cubre el fallo físico o pérdida de ese disco. Es aconsejable conservar copias independientes en ubicaciones protegidas y comprobar periódicamente la restauración. Nunca incluir bases comerciales, comprobantes, credenciales o respaldos en Git; `.gitignore` excluye estos archivos y los directorios temporales.

## 11. Interfaz e internacionalización

La interfaz utiliza un dock lateral, páginas React, tablas, cards, filtros, formularios y un componente modal basado en `dialog` nativo, con gestión de foco, Escape y descarte de cambios. El color de acento y logo personalizan el comercio. Se mantiene una interfaz profesional, sin incorporar emojis decorativos, conservando iconos e ilustraciones existentes como la billetera.

**Internacionalización posterior aprobada por el usuario:** selector ES/EN con cambio de idioma y persistencia tras cerrar y reabrir. El alcance acordado cubre botones, formularios, validaciones, mensajes del backend y textos de gráficos/documentos; los nombres introducidos por el comercio y los identificadores internos no deben traducirse. ARS no cambia al cambiar el idioma. La biblioteca utilizada, el almacenamiento concreto de la preferencia y la cobertura completa deberán confirmarse al publicar el código actualizado; no se atribuye una dependencia i18n específica a la rama pública actual.

**Pulido visual en curso o pendiente de verificación:** sidebar fijo con scroll independiente del contenido, tipografía consistente, modales y microinteracciones discretas, mejor legibilidad de gráficos, tamaños de ventana y traducciones sin desbordamientos. Estos objetivos no implican alterar la lógica comercial.

## 12. Rendimiento

Electron tiene un costo de memoria asociado a Chromium, Node.js y sus procesos auxiliares. La prioridad es que MyDesk responda con fluidez y mantenga un consumo estable durante la jornada, no alcanzar un número arbitrario a costa de la integridad.

La revisión pública incorpora paginación de Inventario y Ventas (hasta 60 registros), agregaciones de Historial desde SQLite, carga diferida de Dashboard con React `lazy` y consultas de Inicio desde una conexión de solo lectura en un worker. La inspección PDF también se ejecuta en un hilo de trabajo separado. Los índices y consultas parametrizadas permiten limitar el trabajo innecesario.

La auditoría documenta como riesgo residual el costo de las agregaciones con grandes volúmenes de ventas. El pulido final debe medir RAM privada y residente, CPU, tiempos de arranque y respuesta, distinguir procesos y heap, y comparar escenarios equivalentes antes y después. Se prevén perfiles descartables con 1.000/10.000 productos, 30.000 ventas, reposo, cambios de idioma, navegación repetida y uso sostenido.

No hay mediciones finales de RAM verificadas en la revisión consultada. La memoria temporal de scrypt y la caché normal de Chromium deben distinguirse de una fuga real. Los resultados se deben registrar cuando se ejecuten las pruebas, sin inventar cifras.

## 13. Testing y auditoría

La suite publicada utiliza `node:test` con bases en memoria y directorios temporales. Existen pruebas dedicadas a recuperación de acceso, respaldos, inventario, ventas, combos, compras y regresiones de auditoría. Los recorridos de interfaz se documentan aparte en `docs/PROGRESS.md`.

Según el cierre documentado el 5 de diciembre de 2026:

| Verificación | Resultado informado |
| --- | ---: |
| Pruebas automatizadas | 52 aprobadas |
| Comprobaciones comerciales | 16 aprobadas |
| Comprobaciones de interrupción/recuperación | 2 aprobadas |
| Comprobaciones de interfaz | 48 aprobadas en 12 recorridos |
| Lint y compilación | Aprobados |

Se revisaron los hallazgos MD-01 a MD-13, incluidos egresos y apertura, fondos históricos, restauración, reintentos, cancelaciones, autenticación, precisión numérica, rendimiento y PDF. La revisión de seguridad terminó con riesgos residuales documentados, no con una garantía de ausencia absoluta de defectos. Las evidencias detalladas residen en `tmp/cierre-auditoria-2026-12-05/` según el informe; `tmp/` está excluido de Git y no fue inspeccionado aquí.

Para cerrar V1 se requiere repetir las pruebas sobre la versión definitiva, incluyendo internacionalización, eliminación de negocio, persistencia, restauración, integridad comercial y cambios visuales. La eliminación debe probarse únicamente con datos ficticios.

## 14. Ejecución en desarrollo y producción

### Requisitos para desarrolladores

- Git y un entorno Windows compatible con la versión de Electron del proyecto.
- Node.js y npm con soporte para las dependencias declaradas, `node:sqlite` y las opciones de `node:test` usadas en los scripts. No se verificó una versión mínima exacta de Node en el manifiesto raíz.
- Conexión a Internet para clonar y descargar dependencias por primera vez.

### Instalación de dependencias

```powershell
git clone https://github.com/Martocarp/MyDesk.git
cd MyDesk
npm ci
npm --prefix FRONTEND/MyDesk ci
```

### Desarrollo

```powershell
npm run dev
```

`BACKEND/launch.mjs` inicia Vite en `127.0.0.1:5173`, abre Electron y detiene el servidor al cerrar la aplicación. El puerto es local; no es la API comercial de MyDesk.

### Build y ejecución local de producción

```powershell
npm run build
npm start
```

Vite genera `FRONTEND/MyDesk/dist/`. Electron sirve el contenido mediante el protocolo local `mydesk://app/`, sin el servidor de desarrollo. Estos comandos ejecutan el proyecto desde el código fuente; no generan un instalador Windows.

### Validaciones

```powershell
npm run lint
npm test
```

### Perfil aislado para simulacros

```powershell
$perfilPrueba = Join-Path $env:TEMP ("MyDesk-Prueba-" + [guid]::NewGuid())
npm run dev -- "--user-data-dir=$perfilPrueba"
```

Verificar que el perfil realmente sea el temporal antes de ejecutar pruebas destructivas. Usar nuevamente el mismo perfil permite comprobar persistencia. El directorio no debe considerarse eliminado automáticamente por cerrar la aplicación; su limpieza se realiza por separado después de comprobar su ruta.

## 15. Metodología de desarrollo

MyDesk se desarrolló de manera incremental, definiendo alcance, arquitectura y reglas antes de implementar cada módulo. El responsable del proyecto dirige las decisiones funcionales y visuales, revisa los resultados y realiza pruebas; Codex asiste en la implementación, refactorización y comprobaciones. La documentación mantiene continuidad entre sesiones y reduce modificaciones no autorizadas.

| Documento | Propósito |
| --- | --- |
| `AGENTS.md` | Instrucciones de trabajo para agentes de código. |
| `ARCHITECTURE.md` | Organización técnica y decisiones de arquitectura. |
| `DECISIONS.md` | Alcance y reglas comerciales aprobadas. |
| `ROADMAP.md` | Etapas y criterios de cierre. |
| `PROGRESS.md` | Avances, pruebas y resultados históricos. |
| `COMMANDS.md` | Convenciones de conversación para dirigir tareas. |
| `IDEAS.md` | Propuestas no necesariamente aprobadas. |

Los comandos `!iniciar`, `!continuar`, `!test`, `!seguridad`, `!revisar`, `!finalizar` y otros se usan como convenciones en las conversaciones con el agente, no como comandos de terminal ni funcionalidades de la aplicación. Las ramas de Git aíslan cambios; la aprobación humana precede a la publicación y la integración cuando así se acuerda.

## 16. Estado, limitaciones y evolución

| Etapa | Situación al 7/12/2026 |
| --- | --- |
| Módulos comerciales y arquitectura | Implementados en la revisión pública. |
| Correcciones de auditoría | Verificadas según los informes publicados, con riesgos residuales. |
| Inglés/español | Aprobado mediante prueba del usuario, no presente en `main` consultada. |
| Eliminar negocio | Aprobado mediante prueba del usuario, no presente en `main` consultada. |
| Pulido UI/UX y Recharts | Solicitado; resultado no comprobado. |
| RAM y estabilidad final | Pendiente de resultados medidos. |
| Testing integral definitivo | Pendiente de cierre comprobado. |
| Instalador y actualizaciones | Pendientes de definición y verificación. |
| GitHub | Repositorio público disponible; publicación del código final y release no verificada. |

El manifiesto raíz declara `1.0.0` e `ISC`, pero el árbol público consultado no incluye un archivo `LICENSE` ni un README principal. Conviene añadir y revisar el texto de licencia elegido antes de presentar la distribución como definitiva. El README del proyecto Vite está dentro de `FRONTEND/MyDesk/`.

### Distribución

El empaquetado deberá incluir los módulos ejecutables de `BACKEND/`, las dependencias necesarias (incluido qpdf WASM) y el build de Vite en las rutas esperadas. Una herramienta como electron-builder es una opción de distribución, no una dependencia confirmada del código público. Se deberá verificar instalación en una PC sin Node ni VS Code, arranque offline, actualización con datos existentes, respaldos, firma de código y comportamiento de Windows ante ejecutables no firmados. Los datos deben permanecer fuera de los archivos reemplazados por el instalador.

### Posibles versiones futuras (no son prestaciones de V1)

- Cuentas diferenciadas de administrador y empleado, permisos por operación y auditoría por actor.
- Operación desde múltiples PCs mediante una máquina servidor y clientes de red, sin compartir directamente el archivo SQLite por LAN.
- Cifrado integrado de la base y respaldos, con gestión y recuperación de claves.
- Devoluciones comerciales avanzadas, inventario físico masivo y nuevas funciones de códigos de barras.
- Acceso remoto o móvil, únicamente si se define un nuevo alcance y modelo de seguridad.

El objetivo actual es estabilizar V1 y evitar agregar funcionalidades que retrasen su cierre.

## 17. Resumen para portfolio

**MyDesk — Sistema de gestión comercial de escritorio.** Aplicación offline-first desarrollada con Electron, React, Vite, JavaScript y SQLite. Integra inventario, ventas, cuentas por cobrar, compras, proveedores, caja y un dashboard de estadísticas con Recharts. Utiliza comunicación IPC controlada, separación por servicios y repositorios, transacciones, persistencia histórica de precios y costos, cálculo de costo promedio ponderado, recuperación de credenciales con scrypt y respaldos consistentes. El proyecto fue desarrollado de forma incremental, con asistencia de IA, decisiones de producto explícitas, pruebas de regresión y revisión de seguridad. Su enfoque es la integridad de los datos y la autonomía operativa de un pequeño comercio.

**Competencias demostradas:** diseño de arquitectura de escritorio, modelado relacional, reglas de negocio, gestión de estado, validación de entradas, seguridad entre procesos, operaciones transaccionales, visualización de datos, migraciones, testing, control de versiones y documentación técnica.

## 18. Referencias del proyecto

Fuentes primarias consultadas en GitHub. Los enlaces apuntan a la revisión utilizada para que futuras modificaciones no alteren la base de esta documentación.

- [Repositorio y árbol de la revisión](https://github.com/Martocarp/MyDesk/tree/cdc62e527b3595053273aa16b4c177e173f3c395)
- [Manifiesto raíz](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/package.json) y [manifiesto frontend](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/FRONTEND/MyDesk/package.json).
- [Arquitectura](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/docs/ARCHITECTURE.md), [decisiones](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/docs/DECISIONS.md), [progreso](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/docs/PROGRESS.md) y [roadmap](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/docs/ROADMAP.md).
- [Proceso principal](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/BACKEND/main.cjs), [preload](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/BACKEND/preload.cjs), [arranque](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/BACKEND/launch.mjs) y [App.jsx](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/FRONTEND/MyDesk/src/App.jsx).
- [Base y migraciones](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/BACKEND/database/database.cjs), [hash de acceso](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/BACKEND/security/access-hash.cjs), [validador PDF](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/BACKEND/validators/pdf.cjs) y [servicio Dashboard](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/BACKEND/services/dashboard-service.cjs).
- [Convenciones de trabajo](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/docs/COMMANDS.md) y [exclusiones de Git](https://github.com/Martocarp/MyDesk/blob/cdc62e527b3595053273aa16b4c177e173f3c395/.gitignore).

Los avances posteriores de internacionalización, eliminación de negocio y pulido provienen de las confirmaciones y decisiones del responsable del proyecto en la conversación, no del código publicado inspeccionado.
