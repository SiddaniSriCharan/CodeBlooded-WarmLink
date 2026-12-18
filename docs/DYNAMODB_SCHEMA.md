# WarmLink DynamoDB Single-Table Schema

WarmLink uses a single Amazon DynamoDB table (`WarmLinkTable`, `PAY_PER_REQUEST`, region `ap-south-1`) with two Global Secondary Indexes (`GSI1`, `GSI2`).

## Table & Index Keys

- **Primary Key**: `PK` (String, HASH), `SK` (String, RANGE)
- **GSI1**: `GSI1PK` (String, HASH), `GSI1SK` (String, RANGE), Projection: `ALL`
- **GSI2**: `GSI2PK` (String, HASH), `GSI2SK` (String, RANGE), Projection: `ALL`

## Entity Key Patterns

| Entity | PK | SK | GSI1PK | GSI1SK | GSI2PK | GSI2SK |
| --- | --- | --- | --- | --- | --- | --- |
| **User** | `USER#<userId>` | `PROFILE` | `EMAIL#<emailLower>` | `USER` | `ROLE#<role>` | `USER#<createdAt>#<userId>` |
| **Donation** | `DONATION#<donationId>` | `METADATA` | `DONATIONS#ALL` | `<status>#<createdAt>#<donationId>` | `DONOR#<donorId>` | `DONATION#<createdAt>#<donationId>` |
| **Shelter** | `SHELTER#<shelterId>` | `METADATA` | `SHELTERS#ALL` | `<createdAt>#<shelterId>` | `OWNER#<ownerUserId>` | `SHELTER#<shelterId>` |
| **Shelter Request** | `REQUEST#<requestId>` | `METADATA` | `REQUESTS#ALL` | `<status>#<priorityRank>#<createdAt>#<requestId>` | `SHELTER#<shelterId>` | `REQUEST#<createdAt>#<requestId>` |
| **Assignment** | `ASSIGNMENT#<assignmentId>` | `METADATA` | `ASSIGNMENTS#ALL` | `<status>#<createdAt>#<assignmentId>` | `VOLUNTEER#<volunteerId>` | `ASSIGNMENT#<createdAt>#<assignmentId>` |
| **Contact Message** | `CONTACT#<contactId>` | `METADATA` | `CONTACTS#ALL` | `<createdAt>#<contactId>` | — | — |

## Access Patterns (Zero Table Scans)

1. **Get user by ID**: `GetItem(PK=USER#<id>, SK=PROFILE)`
2. **Find user by email (login / duplicate check)**: `Query(GSI1, GSI1PK=EMAIL#<email>, GSI1SK=USER)`
3. **List users by role (volunteers count/list)**: `Query(GSI2, GSI2PK=ROLE#Volunteer)`
4. **List donations (all or by status)**: `Query(GSI1, GSI1PK=DONATIONS#ALL, begins_with(GSI1SK, '<status>#'))`
5. **List donations by donor**: `Query(GSI2, GSI2PK=DONOR#<donorId>)`
6. **List all shelters**: `Query(GSI1, GSI1PK=SHELTERS#ALL)`
7. **List requests by shelter**: `Query(GSI2, GSI2PK=SHELTER#<shelterId>)`
8. **List requests sorted by status + priority rank**: `Query(GSI1, GSI1PK=REQUESTS#ALL)`
9. **List assignments (all or available)**: `Query(GSI1, GSI1PK=ASSIGNMENTS#ALL, begins_with(GSI1SK, '<status>#'))`
10. **List volunteer's claimed assignments**: `Query(GSI2, GSI2PK=VOLUNTEER#<volunteerId>)`

## Concurrency Safety

- **Stock Reservation (`POST /matches`)**: Uses `TransactWriteCommand` atomically checking `availableQuantity >= :qty AND availableQuantity = :expectedAvail` on the Donation and `remainingQuantity >= :qty AND remainingQuantity = :expectedRem` on the Shelter Request, plus `attribute_not_exists(PK)` on the new Assignment.
- **Volunteer Assignment Claim (`POST /assignments/{assignmentId}/claim`)**: Uses `UpdateCommand` with `ConditionExpression: "attribute_exists(PK) AND #status = :available AND (attribute_not_exists(volunteerId) OR volunteerId = :nullVal)"`. Concurrent claims resolve atomically: one succeeds (`200`), all others fail with `ConditionalCheckFailedException` (`409 Conflict`).
- **Status Progression (`PATCH /assignments/{assignmentId}/status`)**: Uses `TransactWriteCommand` enforcing valid state transitions (`CLAIMED` -> `PICKED_UP` -> `DELIVERED`) and updating `deliveredQuantity` / statuses on both the Donation and Shelter Request atomically.
