# Shiplog

Shiplog is a MERN-based release and incident tracking application for engineering teams. It helps teams manage services, track deployments, monitor incidents, understand operational risks and review activity through a centralized dashboard.

All application data is persisted in MongoDB and accessed through a Node.js and Express REST API.

## Features

- **Service Management:** Create, view, update and delete services.
- **Deployment Tracking:** Record deployments with version, environment, status and commit details.
- **Incident Management:** Create, update, resolve and reopen incidents with resolution notes.
- **Dashboard Analytics:** View deployment metrics, service health, incident statistics and release history.
- **Risk Assessment:** Calculate explainable service risk scores using failed deployments and unresolved incident severity.
- **Rollback Recommendations:** Identify the latest successful deployment for a service and environment. Recommendations do not execute rollbacks.
- **Similar Incidents:** Find historical incidents matching the same service and error category.
- **Activity History:** Maintain records of successful create, update and delete operations.
- **Search and Filtering:** Search, filter and paginate resource lists.
- **Validation and Error Handling:** Validate API inputs and return meaningful HTTP errors.

## Technologies Used

| Category | Technologies |
|---|---|
| Frontend | React, Vite, JavaScript, CSS |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Validation | Zod |
| API Communication | Axios, REST API |
| Testing | Node.js test runner, Supertest |
| Development Tools | Git, GitHub, npm, Code0 VS Code Extension |

## Architecture

```mermaid
flowchart TD
    A[React + Vite Frontend] --> B[Axios API Client]
    B --> C[Express REST API]
    C --> D[Zod Validation]
    D --> E[Mongoose Models]
    E --> F[(MongoDB)]
    C --> G[Activity History]
```

### Project Structure

```text
shiplog/
├── client/
│   └── src/
│       ├── components/
│       ├── pages/
│       ├── services/
│       └── styles/
├── server/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── tests/
│   └── server.js
├── scripts/
├── docs/
│   └── screenshots/
├── package.json
└── README.md
```

## Getting Started

### Prerequisites

- Node.js 20.19+ or 22.12+
- npm
- MongoDB Community Server or MongoDB Atlas

### Installation

Clone the repository:

```bash
git clone https://github.com/hacker3code/shiplog.git
cd shiplog
```

Install dependencies:

```bash
npm install --prefix server
npm install --prefix client
```

### Environment Configuration

Create the server environment file:

```powershell
Copy-Item server/.env.example server/.env
```

Configure `MONGODB_URI` inside `server/.env`.

For a local MongoDB installation:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/shiplog
```

For MongoDB Atlas, use your own connection string.

Keep credentials private. Never commit `.env` files or expose database credentials in frontend variables.

### Run the Application

Start the application from the project root:

```bash
npm run dev
```

Alternatively, start the backend and frontend separately.

Backend:

```bash
npm run dev:server
```

Frontend:

```bash
npm run dev:client
```

Open the application:

**Frontend:** http://localhost:5173

**Backend health endpoint:** http://localhost:5000/api/health

## API Documentation

All API responses follow a consistent success/error response structure.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | API and database health |
| GET | `/api/overview?days=30` | Dashboard metrics and operational insights |
| GET, POST | `/api/services` | List and create services |
| GET, PATCH, DELETE | `/api/services/:id` | Read, update and delete services |
| GET, POST | `/api/deployments` | List and create deployments |
| GET, PATCH, DELETE | `/api/deployments/:id` | Read, update and delete deployments |
| GET, POST | `/api/incidents` | List and create incidents |
| GET, PATCH, DELETE | `/api/incidents/:id` | Read, update and delete incidents |
| GET | `/api/incidents/:id/similar` | Find similar incidents |
| GET | `/api/activities` | View activity history |

Resource list endpoints support pagination, searching and applicable filters.

## Risk Assessment Logic

Shiplog calculates service risk using operational data:

- Failed deployments in the last seven days add 15 points each, capped at 45.
- Unresolved incidents add points based on severity:
  - Low: 5
  - Medium: 10
  - High: 20
  - Critical: 25
- Incident contribution is capped at 50 points.
- Overall risk is capped at 95.

The dashboard displays the counts and rules behind the risk score.

Rollback recommendations identify the latest successful deployment for the relevant service and environment. They are informational recommendations only.

## Testing

Run the available checks:

```bash
npm run lint
npm run build
npm test
```

The backend test suite covers health checks, validation, CRUD operations, deployment and incident workflows, overview metrics, activity history and persistence.

MongoDB integration tests require a dedicated `MONGODB_TEST_URI`. The integration setup drops the selected test database before running. Never use a production database for testing.

**Validation performed:**
- Lint checks passed.
- Production build passed.
- All 7 backend tests passed.
- Mongoose update response behaviour verified through tests.

## Code0 AI-Assisted Development

The Code0 VS Code extension was used during development to support codebase understanding, workflow tracing, debugging, implementation planning and review.

| Development activity | How Code0 helped | Independent verification |
|---|---|---|
| Architecture analysis | Analysed the React, Express, routes, models and test structure. | Inspected imports and source files across the application. |
| Deployment workflow tracing | Traced deployment data across the frontend, API and database model. | Exercised API requests and checked returned records. |
| Dashboard dependency analysis | Identified the API data sources and dependencies behind dashboard metrics. | Compared dashboard information with API responses and persisted records. |
| Mongoose deprecation investigation | Investigated the deprecated `new: true` update option and suggested a replacement. | Reviewed the diff, ran lint, build and tests. |
| Implementation and review | Assisted with planning and reviewing a focused backend fix. | Checked the PR diff and verified the merged implementation. |

The Mongoose update option was changed to `returnDocument: 'after'`, and a deployment update response assertion was added.

All AI-assisted suggestions were reviewed against the source code and verified through available tests and build checks.

See [PR #1](https://github.com/hacker3code/shiplog/pull/1).

## Screenshots

### Overview Dashboard

![Shiplog Overview](docs/screenshots/overview.png)

### Services Management

![Shiplog Services](docs/screenshots/services.png)

### Deployment Tracking

![Shiplog Deployments](docs/screenshots/deployments.png)

### Incident Management

![Shiplog Incidents](docs/screenshots/incidents.png)

## Scope and Limitations

- The current version is designed as a single-user application; authentication and multi-user authorization are outside the current implementation scope.
- Activity records use a `Demo User` identity.
- MongoDB must be configured separately to enable persistent data storage.
- Rollback suggestions are informational and do not trigger deployment actions.
