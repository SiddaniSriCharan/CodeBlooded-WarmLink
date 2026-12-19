# WarmLink — Intelligent Winter Relief & Volunteer Coordination Platform

WarmLink connects winter clothing/blanket donors, shelters with urgent supply needs, volunteers who handle pickup and delivery, and administrators who monitor impact.

## Architecture & Technology Stack

- **Frontend:** React + Vite (`frontend/`)
- **Backend:** Python 3.12 on **AWS Lambda** (`backend/`)
- **API Routing:** Amazon API Gateway (HTTP API)
- **Database:** Amazon DynamoDB (Single-table design with `PK`, `SK`, `GSI1`, `GSI2`)
- **AWS SDK:** `boto3`
- **Infrastructure as Code:** AWS SAM (`template.yaml`)

## Python Backend Folder Structure

```text
backend/
├── requirements.txt
├── src/
│   ├── config/
│   │   └── env.py                 # Environment configuration
│   ├── db/
│   │   ├── client.py              # Boto3 DynamoDB & in-memory client factory
│   │   ├── in_memory_client.py    # Thread-safe local/test DynamoDB emulator
│   │   └── keys.py                # Single-table PK/SK/GSI key builders & sanitization
│   ├── handlers/
│   │   ├── assignments.py         # Volunteer assignment listing, claim, status updates
│   │   ├── auth.py                # Login & guest donor endpoints
│   │   ├── contact.py             # Contact form endpoint
│   │   ├── dashboard.py           # Admin stats, public impact, health check
│   │   ├── donations.py           # Donor donation CRUD
│   │   ├── matches.py             # Smart matching preview & commit
│   │   ├── requests.py            # Shelter supply requests
│   │   ├── router.py              # AWS Lambda HTTP API router
│   │   ├── shelters.py            # Shelter CRUD
│   │   ├── users.py               # User registration & profile
│   │   └── volunteers.py          # Volunteer registration & assignments
│   ├── repositories/              # DynamoDB data access layer
│   ├── services/
│   │   ├── assignment_service.py  # Concurrency-safe claims & delivery status transitions
│   │   ├── dashboard_service.py   # Impact & admin statistics aggregation
│   │   └── matching_service.py    # Smart matching algorithm & transactional allocation
│   ├── utils/
│   │   ├── auth.py                # scrypt password hashing, HS256 JWT & Cognito claims
│   │   ├── errors.py              # Typed HTTP error classes
│   │   ├── http.py                # CORS headers, JSON parsing, error mapping
│   │   └── validation.py          # Input & enum validation, item type normalization
│   └── local_server.py            # Local HTTP server for development
└── tests/
    └── test_api_and_concurrency.py
```

## Local Testing & Development

### Run the Python Test Suite

```powershell
python -m unittest discover -s backend/tests -v
```

### Run the Local Python API Server (for React Frontend)

```powershell
$env:USE_IN_MEMORY_DB="true"
$env:JWT_SECRET="local-dev-secret-change-me"
python backend/src/local_server.py
```

The server listens on `http://127.0.0.1:4000` (matching `VITE_API_BASE_URL` in `.env.example`).

## AWS SAM Deployment

> **Note:** Ensure AWS CLI and AWS SAM CLI are configured with appropriate credentials before deploying.

```bash
sam build
sam deploy --guided
```

### Required Environment Variables

| Variable | Description | Default |
|---|---|---|
| `DYNAMODB_TABLE` | DynamoDB table name | `WarmLinkTable` |
| `AWS_REGION` | AWS region | `ap-south-1` |
| `JWT_SECRET` | Secret key for signing JWT tokens (required in production) | — |
| `JWT_EXPIRES_IN_SECONDS` | JWT expiration in seconds | `86400` |
| `CORS_ORIGIN` | Allowed CORS origin | `*` |
| `USE_IN_MEMORY_DB` | Set `true` for local in-memory testing | `false` |
| `LOG_LEVEL` | Logging level (`info`, `error`, `silent`) | `info` |

## API Endpoints

- `GET /health` — Service health check
- `POST /auth/login` — Email/password login
- `POST /auth/guest-donor` — Guest donor quick sign-in
- `POST /users`, `GET /users/{userId}` — User registration & profile
- `POST /donations`, `GET /donations`, `GET /donations/{donationId}`, `PUT /donations/{donationId}` — Donations
- `POST /shelters`, `GET /shelters`, `GET /shelters/{shelterId}`, `PUT /shelters/{shelterId}` — Shelters
- `POST /requests`, `GET /requests`, `GET /requests/{requestId}` — Shelter supply requests
- `GET /matches`, `POST /matches` — Smart donation matching preview & transactional commit
- `POST /volunteers`, `GET /volunteers`, `GET /volunteers/{volunteerId}/assignments` — Volunteers
- `GET /assignments`, `POST /assignments/{assignmentId}/claim`, `PATCH /assignments/{assignmentId}/status` — Concurrency-safe volunteer claims & delivery tracking
- `GET /dashboard/stats` — Admin dashboard statistics
- `GET /impact` — Public impact statistics
- `POST /contact` — Contact form submission
