# WarmLink — Intelligent Winter Relief & Volunteer Coordination Platform

WarmLink connects donors, winter relief shelters, and volunteers using a React + Vite frontend and an AWS serverless backend (Node.js Lambda, Amazon API Gateway HTTP API, and Amazon DynamoDB in `ap-south-1`).

## Architecture Overview

- **Frontend**: React 19 + Vite (`src/App.jsx`, `src/api/client.js`)
- **Backend**: Node.js ESM AWS Lambda handlers (`backend/src/handlers/`)
- **Database**: Amazon DynamoDB Single-Table Design (`WarmLinkTable` with `GSI1` and `GSI2`)
- **Infrastructure**: AWS SAM (`template.yaml`) targeting `ap-south-1` (Mumbai)
- **Matching & Concurrency**: Rule-based matching (`backend/src/services/matchingService.js`) with DynamoDB `TransactWriteCommand` and `ConditionExpression` locks to prevent oversubscription and duplicate volunteer claims.

## Local Development & End-to-End Testing

### 1. Install Dependencies

```bash
npm install
npm --prefix backend install
```

### 2. Configure Environment (Optional)

Copy `.env.example` to `.env` if customizing ports or API URLs (never commit `.env`):

```bash
cp .env.example .env
```

### 3. Run Automated Backend Tests

Runs full workflow tests (donor, donation, shelter, request, matching, volunteer claim, pickup, delivery, admin stats, concurrent claim race, validation, and RBAC):

```bash
npm --prefix backend test
```

### 4. Start Backend & Frontend Locally

Terminal 1 (starts local HTTP server wrapping the Lambda router with seeded shelters & requests):
```bash
npm --prefix backend start
```
Terminal 2 (starts Vite React frontend at `http://localhost:5173`):
```bash
npm run dev
```

## AWS Deployment (`ap-south-1`)

Prerequisites: AWS CLI configured with credentials and AWS SAM CLI installed.

```bash
sam build --template-file template.yaml

sam deploy \
  --stack-name warmlink-backend \
  --region ap-south-1 \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    EnvironmentName=dev \
    CorsOrigin="*" \
    JwtSecret="YOUR_STRONG_32_CHAR_RANDOM_SECRET"
```

After deployment completes, set the returned `ApiBaseUrl` output as `VITE_API_BASE_URL` before building the frontend:

```bash
VITE_API_BASE_URL=https://<api-id>.execute-api.ap-south-1.amazonaws.com npm run build
```

To seed initial shelters into your deployed DynamoDB table:

```bash
USE_IN_MEMORY_DB=false AWS_REGION=ap-south-1 DYNAMODB_TABLE=warmlink-dev npm --prefix backend run seed
```

## Documentation

- [API Reference](docs/API.md)
- [DynamoDB Schema & Access Patterns](docs/DYNAMODB_SCHEMA.md)
- [Postman Collection](docs/warmlink-postman-collection.json)
