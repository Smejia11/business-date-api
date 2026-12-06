# business-date-api

**API REST que calcula fechas y horas hábiles en Colombia.**
Recibe una fecha de inicio en UTC y una cantidad de días y/u horas hábiles, y devuelve la fecha
resultante en UTC, saltando fines de semana, festivos colombianos y el tiempo fuera de la jornada.

🌐 **Demo en vivo (Swagger UI):** [business-date-api.vercel.app](https://business-date-api.vercel.app)
· 🇬🇧 [Read in English](README.md)

```bash
curl 'https://business-date-api.vercel.app/api/v1/business-date?date=2025-04-10T15:00:00Z&days=5&hours=4'
# {"date":"2025-04-21T20:00:00Z"}
```

NestJS 11 · TypeScript · Luxon · date-holidays · Swagger / OpenAPI

## Contenido

- [El problema](#el-problema)
- [Reglas de negocio](#reglas-de-negocio)
- [API](#api)
- [Ejemplos resueltos](#ejemplos-resueltos)
- [Arquitectura](#arquitectura)
- [Seguridad y robustez](#seguridad-y-robustez)
- [Ejecutar en local](#ejecutar-en-local)

## El problema

"Responder en 2 días hábiles" o "resolver en 8 horas hábiles" parece sencillo hasta que hay que
calcularlo en código:

- **Los festivos en Colombia se mueven.** Varios se trasladan por ley al lunes siguiente, y otros
  (Jueves y Viernes Santo, Ascensión, Corpus Christi, Sagrado Corazón) dependen de la fecha de la
  Pascua, así que cambian cada año. Una lista fija queda desactualizada.
- **Zonas horarias.** Los servidores y las bases de datos suelen guardar UTC, pero la jornada
  ocurre en `America/Bogota` (UTC−5). Sumar horas en UTC da un resultado equivocado.
- **La jornada tiene pausas.** Las horas hábiles se detienen en el almuerzo y al final del día, y
  continúan el siguiente día hábil.

Un error en cualquiera de estos puntos produce plazos que caen en un festivo o de noche. Esta API
concentra las reglas en un solo lugar para que todos los clientes calculen la misma fecha.

## Reglas de negocio

| Regla | Valor |
|---|---|
| Zona horaria del cálculo | `America/Bogota` |
| Días hábiles | Lunes a viernes, sin festivos colombianos ([`date-holidays`](https://github.com/commenthol/date-holidays), país `CO`) |
| Jornada | 08:00–12:00 y 13:00–17:00 |
| Inicio fuera de la jornada | Se lleva **hacia atrás** al momento laboral más cercano: fin de semana, festivo o antes de las 08:00 → 17:00 del día hábil anterior; después de las 17:00 → 17:00; almuerzo → 12:00 |
| Orden | Primero se suman los `days` y luego las `hours` |
| Al sumar `days` | Conserva la hora del día (ya normalizada) |
| Al sumar `hours` | Se cuentan al minuto: saltan el almuerzo, las noches y los días no hábiles |
| Precisión | Minutos; se descartan segundos y milisegundos |
| Entrada y salida | UTC, ISO 8601 (`...Z`) |

## API

Documentación interactiva (OpenAPI) en **`/api/docs`**. La ruta raíz `/` redirige ahí.

### `GET /api/v1/business-date`

| Parámetro (query) | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `days` | entero, 1–30 | no | Días hábiles a sumar |
| `hours` | entero, 1–24 | no | Horas hábiles a sumar |
| `date` | texto ISO 8601 | no | Fecha de inicio en UTC (por ejemplo `2025-04-10T15:00:00Z`). Por defecto, la hora actual |

Se requiere al menos un parámetro.

**200 OK**

```json
{ "date": "2025-04-21T20:00:00Z" }
```

**400 Bad Request**: todos los errores de validación tienen la misma forma:

```json
{ "error": "InvalidParameters", "message": "days cannot be greater than 30" }
```

| Petición | `message` |
|---|---|
| sin parámetros | `You must provide at least 'date' 'days' or 'hours'.` |
| `days=0` | `days must be a positive number` |
| `days=31` | `days cannot be greater than 30` |
| `hours=25` | `hours cannot be greater than 24` |
| `date=abc` | `date must be a valid ISO 8601 date string` |

## Ejemplos resueltos

Respuestas generadas por esta API. Entre paréntesis, la hora de Bogotá.

| Petición | Respuesta | Por qué |
|---|---|---|
| `date=2025-04-10T15:00:00Z&days=5&hours=4` <br>(jue 10:00) | `2025-04-21T20:00:00Z` <br>(lun 15:00) | El 17 y el 18 de abril de 2025 son Jueves y Viernes Santo. Cinco días hábiles llevan al lunes 21 a las 10:00; cuatro horas después, con la pausa del almuerzo, son las 15:00 |
| `date=2025-04-17T15:00:00Z&days=1` <br>(Jueves Santo 10:00) | `2025-04-21T22:00:00Z` <br>(lun 17:00) | El festivo se lleva al miércoles 17:00; el siguiente día hábil es el lunes, después del Viernes Santo y el fin de semana |
| `date=2025-09-28T23:00:00Z&days=1` <br>(dom 18:00) | `2025-09-29T22:00:00Z` <br>(lun 17:00) | El domingo se lleva al viernes 17:00; un día hábil después es el lunes 17:00 |
| `date=2025-09-26T21:30:00Z&hours=1` <br>(vie 16:30) | `2025-09-29T13:30:00Z` <br>(lun 08:30) | 30 minutos el viernes y 30 el lunes |
| `date=2025-09-23T16:30:00Z&hours=1` <br>(mar 11:30) | `2025-09-23T18:30:00Z` <br>(mar 13:30) | El almuerzo no cuenta |
| `date=2025-12-24T22:00:00Z&hours=2` <br>(mié 17:00) | `2025-12-26T15:00:00Z` <br>(vie 10:00) | La jornada ya terminó y el 25 de diciembre es festivo: las horas empiezan el 26 a las 08:00 |

## Arquitectura

```
src/
├── main.ts                       # arranque: ValidationPipe, Helmet, pino, Swagger
├── app.module.ts                 # límite de peticiones global (ThrottlerGuard)
└── business-date/
    ├── domain/businessDay.ts     # IBusinessDateService: el contrato
    ├── application/              # BusinessDateService: reglas de negocio (Luxon + date-holidays)
    └── infrastructure/           # controlador, DTO, módulo de Nest, tipo de respuesta
```

El controlador depende de la clase abstracta `IBusinessDateService`. El módulo de Nest la asocia
a `BusinessDateService`, así que las reglas se pueden probar o reemplazar sin tocar la capa HTTP.

## Seguridad y robustez

- **Validación de entradas** con `class-validator` y un `ValidationPipe` global: convierte tipos,
  aplica límites (`days` ≤ 30, `hours` ≤ 24) y elimina parámetros desconocidos.
- **Errores uniformes**: los errores de validación se devuelven como `InvalidParameters` con un
  mensaje legible.
- **Límite de peticiones** con `@nestjs/throttler`: 50 por minuto (cabeceras `X-RateLimit-*`).
- **Cabeceras de seguridad** con Helmet, incluida una Content Security Policy que solo permite los
  recursos que necesita Swagger UI.
- **Logs HTTP estructurados** con `pino-http`.

## Ejecutar en local

Requisitos: Node.js 20+ y pnpm.

```bash
pnpm install
pnpm run start:dev        # http://localhost:3000 → Swagger UI
pnpm test                 # pruebas unitarias (Jest)
pnpm run test:e2e         # pruebas HTTP contra la app (Supertest)
pnpm run build && pnpm run start:prod
```

El puerto se cambia con la variable de entorno `PORT`. La app se despliega en Vercel con
`vercel.json`.

