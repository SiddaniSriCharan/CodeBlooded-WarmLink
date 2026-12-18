# WarmLink Backend API Documentation

Base URL (local): `http://127.0.0.1:4000`
Base URL (AWS): Output `ApiBaseUrl` from `template.yaml` in `ap-south-1`

All error responses follow a consistent JSON structure:
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR | UNAUTHORIZED | FORBIDDEN | NOT_FOUND | CONFLICT | INTERNAL_ERROR",
    "message": "Human-readable error description"
  },
  "requestId": "..."
}
```

## Authentication & RBAC

Protected endpoints require `Authorization: Bearer <token>` (HS256 JWT issued by `/auth/login`, `/auth/guest-donor`, `/users`, or `/volunteers`; also compatible with API Gateway Cognito JWT Authorizer claims).

Roles: `Donor`, `Shelter`, `Volunteer`, `Admin`.

| Method | Path | Auth / Role | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Health check |
| `POST` | `/auth/login` | Public | Authenticate email + password, returns `{ token, user }` |
| `POST` | `/auth/guest-donor` | Public | Issue/reuse session for passwordless landing-page donors |
| `POST` | `/users` | Public | Register a user (`Donor`, `Shelter`, `Volunteer`, `Admin`), returns `{ user, token }` |
| `GET` | `/users/{userId}` | Self or `Admin` | Fetch user profile |
| `POST` | `/donations` | `Donor` or `Admin` | Create donation (`AVAILABLE`) |
| `GET` | `/donations` | Public | List donations (`?status=AVAILABLE&itemType=Blankets&donorId=...`) |
| `GET` | `/donations/{donationId}` | Public | Fetch donation by ID |
| `PUT` | `/donations/{donationId}` | Owner `Donor` or `Admin` | Update donation details/quantity |
| `POST` | `/shelters` | `Shelter` or `Admin` | Register a shelter |
| `GET` | `/shelters` | Public | List all registered shelters |
| `GET` | `/shelters/{shelterId}` | Public | Fetch shelter details + its supply requests |
| `PUT` | `/shelters/{shelterId}` | Owner `Shelter` or `Admin` | Update shelter details |
| `POST` | `/requests` | Owner `Shelter` or `Admin` | Create shelter supply request (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`) |
| `GET` | `/requests` | Public | List shelter requests (`?shelterId=...&status=...&priority=...`) |
| `GET` | `/requests/{requestId}` | Public | Fetch shelter request by ID |
| `GET` | `/matches` | Authenticated | Preview rule-based donation-shelter matches (`?includeAssignments=true`) |
| `POST` | `/matches` | `Admin` or `Shelter` | Run matching & atomically reserve stock / create assignments (or pass `{ donationId, requestId, quantity }`) |
| `POST` | `/volunteers` | Public | Register volunteer (`Volunteer` role) and return `{ volunteer, user, token }` |
| `GET` | `/volunteers` | `Admin`, `Volunteer`, `Shelter` | List registered volunteers |
| `GET` | `/volunteers/{volunteerId}/assignments` | Self `Volunteer` or `Admin` | Retrieve assignments belonging to a volunteer |
| `GET` | `/assignments` | `Volunteer`, `Admin`, `Shelter` | List assignments (`?status=AVAILABLE` for pickup board) |
| `POST` | `/assignments/{assignmentId}/claim` | `Volunteer` or `Admin` | Concurrency-safe conditional claim (`AVAILABLE` -> `CLAIMED`) |
| `PATCH` | `/assignments/{assignmentId}/status` | Assigned `Volunteer` or `Admin` | Transition `CLAIMED` -> `PICKED_UP` -> `DELIVERED` |
| `GET` | `/dashboard/stats` | `Admin` | Full admin metrics (`totalDonations`, `totalShelters`, `totalVolunteers`, `totalDeliveredSupplies`, `pendingDonations`, `activeAssignments`, `urgentShelterRequests`) |
| `GET` | `/impact` | Public | Non-PII aggregate impact metrics for landing page |
| `POST` | `/contact` | Public | Persist contact inquiry to DynamoDB |
