# Shiplog

Shiplog is a MERN release and incident tracking application for engineering teams. Services, deployments, incidents, risk signals and activity are stored in MongoDB and loaded through the Express API. The React UI has no seeded records or browser-storage data fallback: when the API/database is unavailable it shows a connection error rather than fake success.

## Features

- Create, read, update and delete services, deployments and incidents.
- Search, filter and paginate resource lists (maximum 100 records per API page).
- Resolve/reopen incidents and retain resolution notes in MongoDB.
- Record activity events after successful create, update and delete operations.
- Dashboard analytics from persisted deployment and incident records.
- Explainable service risk scoring: failed deployments in the last 7 days add 15 points each (capped at 45); unresolved incidents add low 5, medium 10, high 20 or critical 25 points each (capped at 50); total is capped at 95. The dashboard shows the counts and rules behind each score.
- Find similar incidents only when both service and error category match.
- Recommend the latest successful deployment for each service/environment. Recommendations do not trigger a rollback.

## Architecture

```mermaid
flowchart LR
  React[React + Vite] -->|Axios /api| Express[Express REST API]
  Express --> Validate[Zod validation and error middleware]
  Validate --> Models[Mongoose models]
  Models --> Mongo[(MongoDB)]
  Express --> Activity[Activity audit records]
```

```text
client/src/                 React dashboard, Axios API client, styles
server/server.js            Express app and startup
server/routes/api.js        REST resources, analytics and risk rules
server/models/              Service, Deployment, Incident and Activity schemas
server/middleware/          Zod input validation and centralized errors
server/tests/api.test.js    API and optional MongoDB integration tests
scripts/dev.js              Root development process launcher
```

## Requirements

- Node.js 20.19+ or 22.12+ and npm
- MongoDB Community Server or a MongoDB Atlas database

## Setup

Install project dependencies if this is a fresh checkout (they are already installed in the development workspace):

```powershell
npm install --prefix server
npm install --prefix client
```

Create the server environment file:

```powershell
Copy-Item server/.env.example server/.env
```

Set `MONGODB_URI` in `server/.env` to your local MongoDB URI or Atlas connection string. For a local service, use `mongodb://127.0.0.1:27017/shiplog`. For MongoDB Atlas, create a cluster and a dedicated database user, allow the server's outbound IP in Network Access, and copy the Atlas driver connection string into `MONGODB_URI` (replace its database name with `shiplog`). Keep credentials in `.env`; it is ignored by Git. Never put the MongoDB URI in the frontend or commit/share it.

Start the application from the project root:

```powershell
npm run dev
```

Open <http://localhost:5173>. The API listens on port 5000 and is available at <http://localhost:5000/api/health>. The root launcher starts the UI without the API if no `server/.env` MongoDB URI is configured. A configured URI is required for all persisted application workflows.

Frontend API configuration in `client/.env` (copy from `client/.env.example`):

```dotenv
VITE_API_URL=http://localhost:5000/api
# Proxy target used by Vite when requesting /api paths
VITE_API_TARGET=http://localhost:5000
```

`server/.env.example` lists `PORT`, `NODE_ENV`, `MONGODB_URI`, and `CLIENT_URL`. `CLIENT_URL` is a comma-separated allowlist of browser origins; in production set it to the exact deployed frontend origin(s), for example `https://shiplog.example.com`. `VITE_API_URL` is public configuration and should point to the deployed API's `/api` base URL. No secrets belong in `client/.env` or any `VITE_*` variable.

### Deployment configuration

- Configure `MONGODB_URI`, `PORT`, `NODE_ENV=production`, and `CLIENT_URL` as backend deployment environment variables. Do not use a `MONGODB_TEST_URI` for the deployed service.
- Configure `VITE_API_URL=https://<your-api-host>/api` at frontend build time, then run `npm run build` and deploy the generated `client/dist` directory to a static host.
- Deploy the Express service with `npm start --prefix server` (or the host's equivalent). The existing `GET /api/health` endpoint reports API readiness and MongoDB connection state; configure the platform health probe to use it.
- Use HTTPS for both deployed origins and allow only the exact frontend origin(s) in `CLIENT_URL`. CORS is environment-configured and does not expose database credentials.
- For local development, `npm run dev` starts the Vite frontend and starts Express only when `server/.env` contains a MongoDB URI.

## API

All API responses use `{ "success": true, "data": ... }` on success and a meaningful HTTP status with `{ "success": false, "message": ... }` on errors.

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/health` | API and MongoDB readiness |
| GET | `/api/overview?days=30` | Metrics, services, deployments, incidents, 7-day chart, risk assessments and rollback recommendations |
| GET/POST | `/api/services` | Paginated/searchable service list and create |
| GET/PATCH/DELETE | `/api/services/:id` | Read, update or delete a service; referenced services return 409 on delete |
| GET/POST | `/api/deployments` | Paginated/filterable deployment list and create |
| GET/PATCH/DELETE | `/api/deployments/:id` | Read, update or delete a deployment |
| GET/POST | `/api/incidents` | Paginated/filterable incident list and create |
| GET/PATCH/DELETE | `/api/incidents/:id` | Read, update/resolve or delete an incident |
| GET | `/api/incidents/:id/similar` | Historical incidents matching service and error category |
| GET | `/api/activities` | Paginated activity history |

Resource list endpoints accept `page`, `limit` (1–100), `search`, `status`, `environment`, `service`, `severity` and `errorCategory` where applicable. Responses include `pagination: { page, limit, total, pages }`.

## Testing

Run frontend checks and backend tests:

```powershell
npm run lint
npm run build
npm test
```

Health, invalid-body, invalid-pagination, malformed-ID and API error behavior tests run without MongoDB. Database CRUD, persistence, pagination, incident matching, analytics/risk, rollback recommendation and activity tests run only when `MONGODB_TEST_URI` points to an available **dedicated test database**:

```powershell
$env:MONGODB_TEST_URI = "mongodb://127.0.0.1:27017/shiplog_test"
npm test
```

The integration suite drops the selected test database before running. Never point `MONGODB_TEST_URI` to development or production data. Without this variable the database-backed tests are skipped, not passed.

## Demo limitations

- This is a single-user demonstration environment. Authentication and multi-user authorization are intentionally not implemented; activity attribution uses the clearly labelled `Demo User` identity.
- MongoDB must be installed/configured separately; the application does not silently substitute browser or in-memory data.
- No public repository or hosted demo URL has been configured by this project yet.
