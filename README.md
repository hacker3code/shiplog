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

Install project dependencies if this is a fresh checkout:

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

`server/.env.example` lists `PORT`, `NODE_ENV`, `MONGODB_URI`, `MONGODB_TEST_URI`, and `CLIENT_URL`. `CLIENT_URL` is a comma-separated allowlist of browser origins; in production set it to the exact deployed frontend origin(s). `VITE_API_URL` is public configuration and should point to the deployed API's `/api` base URL. No secrets belong in `client/.env` or any `VITE_*` variable.

### Deployment configuration

- Configure `MONGODB_URI`, `PORT`, `NODE_ENV=production`, and `CLIENT_URL` as backend deployment environment variables. Do not use a `MONGODB_TEST_URI` for the deployed service.
- Configure `VITE_API_URL=https://<your-api-host>/api` at frontend build time, then run `npm run build` and deploy the generated `client/dist` directory to a static host.
- Deploy the Express service with `npm start --prefix server` (or the host's equivalent). The existing `GET /api/health` endpoint reports API readiness and MongoDB connection state; configure the platform health probe to use it.
- Use HTTPS for both deployed origins and allow only the exact frontend origin(s) in `CLIENT_URL`.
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

The project test suite includes health, validation, resource CRUD, deployment/incident workflows, overview/activity, not-found handling and persistence checks. The MongoDB integration tests use `MONGODB_TEST_URI` when configured. It must point to a dedicated test database: the integration setup drops the selected test database before running. Never point it to development or production data. Without a test database, database-backed tests may be skipped rather than executed.

## Code0 AI-assisted development

I used the **Code0 VS Code extension** during development to understand the codebase, trace workflows, investigate a bug, plan a focused change and review the result. AI suggestions were treated as a starting point; I checked the relevant source code and verified the resulting behaviour.

| Development activity | How Code0 assisted | What I independently checked | Outcome |
| --- | --- | --- | --- |
| Codebase and architecture understanding | Analysed the React, Express, route, model and test structure to build an overview of the application. | Followed the imports and inspected the corresponding client, server and model files. | Established how the main application layers fit together before making changes. |
| Deployment workflow tracing | Traced the deployment workflow across the UI, API route and MongoDB model. | Exercised the deployment API and checked the returned records and related service references. | Confirmed how deployment data flows through the application. |
| Dashboard dependency analysis | Identified the API-backed data and dependencies used by the overview dashboard. | Compared the dashboard's displayed information with the overview API response and persisted records. | Improved understanding of how dashboard metrics are derived. |
| Mongoose deprecation investigation | Helped investigate the deprecated `new: true` option and plan a small, targeted replacement. | Reviewed the diff, ran lint and build, and ran the backend test suite; all 7 tests passed. | Replaced it with `returnDocument: 'after'` and added a response assertion for the deployment update. |
| Implementation planning and review | Helped prepare the change plan and inspect the proposed implementation for regressions and security concerns. | Reviewed the changed files, checked the PR diff and confirmed the branch merged into `main`. | Merged the focused fix in [PR #1](https://github.com/hacker3code/shiplog/pull/1). |

**Human verification:** The final implementation was reviewed against the actual source and exercised through the available lint, production build and backend tests. Code0 did not replace running or checking the application.

## Screenshots and demonstration

Add genuine screenshots of the running application to `docs/screenshots/` and embed them here before submission. Suggested captures:

- Overview dashboard with live API-backed metrics.
- Services list and create/edit workflow.
- Deployments list and deployment details.
- Incidents list showing status and resolution workflow.

A short screen recording demonstrating one complete workflow is also useful. Do not include credentials, tokens, private customer data or environment-file contents in screenshots.

## Known limitations

- This is a single-user demonstration environment. Authentication and multi-user authorization are not implemented; activity attribution uses the clearly labelled `Demo User` identity.
- MongoDB must be installed/configured separately; the application does not silently substitute browser or in-memory data.
- A hosted demo URL has not been configured. Run the application locally using the setup instructions above.
