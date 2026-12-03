# StorageMap

A web application for organizing household belongings, managing storage locations, and quickly finding stored items.

**Live application:** [StorageMap](https://storagemap-production.up.railway.app/)

## Favorite Quote

> "But what is grief, if not love persevering?"
>
> — Vision, *WandaVision* (2021)

---

> "The sky's the same color everywhere, isn't it?"
>
> — Kei Nagase, *Ace Combat 5: The Unsung War* (2004)

---

> "Scars can heal and reveal just where you are."
>
> — Rachel House, *Moana* (2016)

## Features

- Register, log in, and log out securely.
- Maintain a separate inventory for each user.
- Create, rename, move, and delete storage locations and sublocations.
- Organize storage locations into nested hierarchies.
- Move locations together with their contents.
- Create, edit, move, and delete inventory items.
- Manage item quantities and descriptions.
- Search for items using case-insensitive partial-name matching.
- Filter items by storage location, including descendant locations.
- View items across all storage locations.
- Confirm item deletion before removing inventory records.
- Prevent deletion of locations containing items or sublocations.
- Persist user accounts, sessions, locations, and items in SQLite.
- Access the application through a responsive web interface.

## Technology Stack

| Component | Technology |
| --- | --- |
| Frontend | React |
| Backend | Node.js and Express |
| Database | SQLite (better-sqlite3) |
| Authentication | Server-side sessions and HTTP-only cookies |
| Password hashing | Node.js scrypt |
| Security headers | Helmet |
| Rate limiting | express-rate-limit |
| Frontend testing | Jest and React Testing Library |
| Backend testing | Node.js test runner |
| Backend linting | ESLint |
| Hosting | Railway |

## Architecture

During development, the React frontend and Express backend run on separate ports. The React development server proxies API requests to the backend.

In production, Express serves both the compiled React application and the REST API from a single origin.

SQLite stores user accounts, authentication sessions, storage locations, categories, and inventory items. Inventory access is restricted to the authenticated user.

## Prerequisites

- Node.js 24.x
- npm
- Git

## Installation

Clone the repository and navigate to the project directory:

```bash
git clone https://github.com/deark736/storagemap.git
cd storagemap
```

Install frontend and backend dependencies:

```bash
npm ci
npm ci --prefix backend
```

## Running Locally

### Start the backend

From the project root, run:

```bash
npm start --prefix backend
```

The backend runs at http://localhost:3000 by default.

The local SQLite database is initialized automatically at `backend/storagemap.db` unless a different database path is configured.

### Start the frontend

Open a separate terminal in the project root.

On Windows PowerShell:

```powershell
$env:PORT = '3001'
npm start
```

On macOS or Linux:

```bash
PORT=3001 npm start
```

Open http://localhost:3001 in your browser.

## API Overview

| Endpoint | Purpose |
| --- | --- |
| `/api/health` | Application health check |
| `/api/auth/register` | User registration |
| `/api/auth/login` | User authentication |
| `/api/auth/me` | Current authenticated user |
| `/api/auth/logout` | Session termination |
| `/api/locations` | Storage location management |
| `/api/items` | Inventory item management and search |

Inventory endpoints require authentication. State-changing API requests require the `X-StorageMap-Request: 1` header, which is supplied automatically by the frontend.

## Security

StorageMap implements the following security measures:

- Password hashing using scrypt and randomly generated salts.
- Cryptographically random session tokens stored as hashes in the database.
- HTTP-only session cookies with SameSite=Lax.
- Secure session cookies in production.
- Session expiration and server-side invalidation.
- User-specific inventory access controls.
- Database-level inventory ownership constraints.
- Parameterized SQL queries.
- Authentication request rate limiting.
- Cross-site request forgery protection using a custom request header.
- Production security headers and Content Security Policy.
- Prevention of caching authentication and protected inventory responses.
- JSON request body size limits.
- Sanitized API error responses.

Production deployment requires HTTPS and a persistent database location.

## Testing

Run all frontend tests from the project root:

```bash
npm test -- --watchAll=false --runInBand
```

Run all backend tests:

```bash
npm test --prefix backend
```

Run backend linting:

```bash
npm run lint --prefix backend
```

Audit backend production dependencies:

```bash
npm audit --prefix backend --omit=dev
```

Automated tests cover authentication, database integrity, inventory ownership, storage location management, item management, search, request protection, and API error handling.

## Production Build

From the project root:

```bash
npm ci
npm run build:production
```

The production build installs backend production dependencies and generates the optimized React application in the `build` directory.

The production build excludes backend development dependencies. To restore them for local development and linting, run:

```bash
npm ci --prefix backend
```

## Environment Variables

| Variable | Description |
| --- | --- |
| `NODE_ENV` | Set to `production` when deploying |
| `PORT` | Express listening port; defaults to 3000 |
| `DATABASE_PATH` | SQLite database file path; an absolute path is required in production |

When running on Railway, StorageMap also uses Railway-provided environment variables to validate the persistent volume configuration and determine the client IP for authentication rate limiting.

## Railway Deployment

StorageMap is deployed on Railway as a single Express service with a persistent SQLite volume.

- Live application: https://storagemap-production.up.railway.app/
- API healthcheck: https://storagemap-production.up.railway.app/api/health

### Service Configuration

| Setting | Value |
| --- | --- |
| Deployment branch | `main` |
| Root directory | `/` |
| Builder | Railpack |
| Node.js version | 24.x |
| Region | US East (Virginia) |
| Build command | `npm run build:production` |
| Start command | `npm run start:production` |
| Healthcheck path | `/api/health` |
| Healthcheck timeout | 300 seconds |
| Replicas | 1 |
| Restart policy | On Failure |
| Maximum restart attempts | 3 |
| Serverless | Enabled |
| Volume mount path | `/data` |

### Production Environment Variables

```dotenv
NODE_ENV=production
DATABASE_PATH=/data/storagemap.db
RAILPACK_NO_SPA=1
```

Railway supplies the `PORT` environment variable automatically.

The `RAILPACK_NO_SPA` variable disables automatic static-site detection so that StorageMap runs through its Express production server.

### Deployment Procedure

1. Create a Railway project connected to the GitHub repository.
2. Configure the service to deploy from the `main` branch.
3. Apply the build, start, healthcheck, and restart settings.
4. Enable Serverless.
5. Attach a persistent volume mounted at `/data`.
6. Configure the production environment variables.
7. Deploy the application.
8. Generate a public HTTPS domain targeting the application's listening port.
9. Verify the health endpoint, authentication, inventory functionality, and database persistence.

### Production Verification

The initial production deployment was successfully verified on December 3, 2026.

The following production checks passed:

- Public HTTPS access and API healthcheck.
- React frontend rendering and backend connectivity.
- User registration, login, and logout.
- Secure, HTTP-only session cookies with SameSite=Lax.
- Storage location and sublocation creation.
- Item creation, editing, movement, and deletion.
- Item search and location filtering.
- Inventory isolation between separate user accounts.
- Authentication session and inventory persistence after a service restart.
- Protection against deletion of non-empty storage locations.
- Persistence of inventory deletions after browser refresh.
- Session cookie removal after logout.

These checks verify the tested production workflows but do not constitute a comprehensive security audit.

The application was initially deployed using Railway's trial allowance, with Railway Free as the intended long-term hosting plan. Service availability is subject to the plan's resource and usage limits. Serverless is enabled to reduce resource consumption during inactivity.

## Database Persistence

The SQLite database must be stored outside the application build directory in production.

On Railway, the database must be located at:

```text
/data/storagemap.db
```

A persistent volume is required to preserve data across application deployments and restarts.

Local database files, SQLite journal files, environment files, and generated build files are excluded from version control.

Persistent storage is not a substitute for database backups.

## Current Limitations

- Item category assignment and category management are not yet available through the application interface.
- Storage location icon customization is not yet available.
- Password reset and email verification are not implemented.
- Authentication rate limits are stored in memory and reset when the server restarts.
- The production architecture is intended for a single service instance using SQLite.
- Some frontend development and build dependencies have unresolved audit findings.
- Automated production database backups are not configured.
- Serverless hosting may introduce delays when the application wakes from inactivity.
- Production resource consumption and long-term Free plan sustainability require monitoring.
- Database persistence after a service restart has been verified, but persistence after a full redeployment has not yet been independently verified.
- Railway client IP handling for authentication rate limiting has not yet been independently verified in production.
