"""Deterministic, idempotent demo data seeder for WarmLink (Hyderabad Winter Relief).

Generates interconnected records directly in DynamoDB (`warmlink-dev` by default):
  - 6 Donors
  - 8 Volunteers (Arjun Kumar, Priya Sharma, Rahul Reddy, Sneha Patel, Kiran Rao,
    Aditya Verma, Neha Singh, Vikram Das)
  - 6 Hyderabad Shelters (including Hope Winter Shelter)
  - 30 Donations across 6 Hyderabad Collection Points and 5 Winter Categories
  - 12 Shelter Supply Requests (CRITICAL, HIGH, MEDIUM, LOW)
  - 16 Volunteer Pickup & Delivery Assignments (AVAILABLE, CLAIMED, PICKED_UP, DELIVERED)

Inventory invariant is strictly enforced for every donation:
  quantity == availableQuantity + reservedQuantity + pickedUpQuantity + deliveredQuantity

All seeded items carry `isDemo = True` and deterministic `demo_*` IDs so repeated runs
never create duplicates and `--clear` removes only demo records.

Usage:
  python backend/scripts/seed_demo_data.py                # seed warmlink-dev in ap-south-1
  python backend/scripts/seed_demo_data.py --clear        # remove only demo records
  python backend/scripts/seed_demo_data.py --dry-run      # print summary without writing
"""

import argparse
import json
import os
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from src.db.keys import Keys  # noqa: E402

COLLECTION_POINTS = [
    ("Madhapur Collection Centre", 17.4483, 78.3915),
    ("Gachibowli Relief Point", 17.4401, 78.3489),
    ("Kukatpally Donation Hub", 17.4849, 78.4138),
    ("Secunderabad Collection Centre", 17.4399, 78.4983),
    ("Hitech City Donation Centre", 17.4435, 78.3772),
    ("Banjara Hills Relief Centre", 17.4156, 78.4347),
]

DONORS = [
    ("demo_usr_don_1", "Ananya Sharma", "ananya.demo@warmlink.example"),
    ("demo_usr_don_2", "Rohan Kulkarni", "rohan.demo@warmlink.example"),
    ("demo_usr_don_3", "Meera Nair", "meera.demo@warmlink.example"),
    ("demo_usr_don_4", "Siddharth Joshi", "siddharth.demo@warmlink.example"),
    ("demo_usr_don_5", "Divya Menon", "divya.demo@warmlink.example"),
    ("demo_usr_don_6", "Karthik Iyer", "karthik.demo@warmlink.example"),
]

VOLUNTEERS = [
    ("demo_usr_vol_1", "Arjun Kumar", "arjun.demo@warmlink.example", "+91-9848000001", "Madhapur"),
    ("demo_usr_vol_2", "Priya Sharma", "priya.demo@warmlink.example", "+91-9848000002", "Gachibowli"),
    ("demo_usr_vol_3", "Rahul Reddy", "rahul.demo@warmlink.example", "+91-9848000003", "Kukatpally"),
    ("demo_usr_vol_4", "Sneha Patel", "sneha.demo@warmlink.example", "+91-9848000004", "Secunderabad"),
    ("demo_usr_vol_5", "Kiran Rao", "kiran.demo@warmlink.example", "+91-9848000005", "Hitech City"),
    ("demo_usr_vol_6", "Aditya Verma", "aditya.demo@warmlink.example", "+91-9848000006", "Banjara Hills"),
    ("demo_usr_vol_7", "Neha Singh", "neha.demo@warmlink.example", "+91-9848000007", "Madhapur"),
    ("demo_usr_vol_8", "Vikram Das", "vikram.demo@warmlink.example", "+91-9848000008", "Gachibowli"),
]

SHELTERS = [
    ("demo_shl_1", "Hope Winter Shelter", "Madhapur", "Madhapur, Hyderabad", "Emergency shelter", "120 beds"),
    ("demo_shl_2", "Asha Night Care Home", "Gachibowli", "Gachibowli, Hyderabad", "Night shelter", "90 beds"),
    ("demo_shl_3", "Naya Savera Refuge", "Kukatpally", "Kukatpally, Hyderabad", "Family shelter", "80 beds"),
    ("demo_shl_4", "Shanti Bhavan Shelter", "Secunderabad", "Secunderabad, Hyderabad", "Emergency shelter", "150 beds"),
    ("demo_shl_5", "Warm Horizon Home", "Hitech City", "Hitech City, Hyderabad", "Transit shelter", "70 beds"),
    ("demo_shl_6", "Karuna Community Shelter", "Banjara Hills", "Banjara Hills, Hyderabad", "Community shelter", "110 beds"),
]

CATEGORIES = [
    ("Blankets", [50, 35, 40, 30, 45, 25]),
    ("Winter Jackets", [25, 20, 30, 18, 22, 15]),
    ("Sweaters", [30, 28, 24, 20, 35, 22]),
    ("Woollen Socks", [60, 45, 50, 40, 55, 35]),
    ("Winter Kits", [20, 18, 25, 16, 22, 14]),
]


def _iso(days_ago: int, hours_ago: int = 0) -> str:
    dt = datetime.now(timezone.utc) - timedelta(days=days_ago, hours=hours_ago)
    return dt.replace(microsecond=0).isoformat()


def build_demo_items() -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    users_by_id: Dict[str, Dict[str, Any]] = {}

    # 1. Donors
    for idx, (uid, name, email) in enumerate(DONORS):
        ts = _iso(20 - idx)
        user = {
            **Keys.user(uid),
            **Keys.user_email_gsi(email),
            **Keys.user_role_gsi("Donor", ts, uid),
            "entityType": "USER",
            "userId": uid,
            "name": name,
            "email": email,
            "role": "Donor",
            "phone": f"+91-98490000{idx + 1:02d}",
            "location": COLLECTION_POINTS[idx % len(COLLECTION_POINTS)][0],
            "interest": "Winter relief donations",
            "hasPassword": False,
            "isDemo": True,
            "createdAt": ts,
            "updatedAt": ts,
        }
        items.append(user)
        users_by_id[uid] = user

    # 2. Volunteers
    for idx, (uid, name, email, phone, area) in enumerate(VOLUNTEERS):
        ts = _iso(18 - (idx % 10))
        user = {
            **Keys.user(uid),
            **Keys.user_email_gsi(email),
            **Keys.user_role_gsi("Volunteer", ts, uid),
            "entityType": "USER",
            "userId": uid,
            "name": name,
            "email": email,
            "role": "Volunteer",
            "phone": phone,
            "location": f"{area}, Hyderabad",
            "interest": "Pickup & shelter delivery",
            "hasPassword": False,
            "isDemo": True,
            "createdAt": ts,
            "updatedAt": ts,
        }
        items.append(user)
        users_by_id[uid] = user

    # 3. Shelters
    shelters_by_id: Dict[str, Dict[str, Any]] = {}
    for idx, (sid, name, area, location, stype, cap) in enumerate(SHELTERS):
        ts = _iso(25 - idx)
        owner_id = f"demo_usr_shl_{idx + 1}"
        sh = {
            **Keys.shelter(sid),
            **Keys.shelter_list_gsi(ts, sid),
            **Keys.shelter_owner_gsi(owner_id, sid),
            "entityType": "SHELTER",
            "shelterId": sid,
            "ownerUserId": owner_id,
            "name": name,
            "area": area,
            "location": location,
            "type": stype,
            "capacity": cap,
            "contactPhone": f"+91-40-23000{idx + 1:03d}",
            "contactEmail": f"shelter{idx + 1}.demo@warmlink.example",
            "isDemo": True,
            "createdAt": ts,
            "updatedAt": ts,
        }
        items.append(sh)
        shelters_by_id[sid] = sh

    # 4. 30 Donations (5 categories x 6 collection points)
    donations_by_id: Dict[str, Dict[str, Any]] = {}
    don_counter = 1
    for cat_idx, (cat_name, quantities) in enumerate(CATEGORIES):
        for cp_idx, (cp_name, lat, lng) in enumerate(COLLECTION_POINTS):
            did = f"demo_don_{don_counter:03d}"
            donor_id, donor_name, donor_email = DONORS[(don_counter - 1) % len(DONORS)]
            qty = quantities[cp_idx]
            ts = _iso(14 - (don_counter % 13), hours_ago=(don_counter * 3) % 24)
            don = {
                **Keys.donation(did),
                **Keys.donation_list_gsi("AVAILABLE", ts, did),
                **Keys.donation_donor_gsi(donor_id, ts, did),
                "entityType": "DONATION",
                "donationId": did,
                "donorId": donor_id,
                "donorName": donor_name,
                "donorEmail": donor_email,
                "itemType": cat_name,
                "quantity": qty,
                "availableQuantity": qty,
                "reservedQuantity": 0,
                "pickedUpQuantity": 0,
                "deliveredQuantity": 0,
                "description": f"Clean, packed {cat_name.lower()} donated at {cp_name}.",
                "pickupLocation": cp_name,
                "coordinates": {"lat": str(lat), "lng": str(lng)},
                "status": "AVAILABLE",
                "isDemo": True,
                "createdAt": ts,
                "updatedAt": ts,
            }
            donations_by_id[did] = don
            don_counter += 1

    # 5. 12 Shelter Requests
    request_specs = [
        ("demo_req_001", "demo_shl_1", "Blankets", 30, "CRITICAL"),
        ("demo_req_002", "demo_shl_2", "Blankets", 25, "HIGH"),
        ("demo_req_003", "demo_shl_3", "Winter Jackets", 20, "CRITICAL"),
        ("demo_req_004", "demo_shl_4", "Winter Jackets", 18, "HIGH"),
        ("demo_req_005", "demo_shl_5", "Sweaters", 20, "MEDIUM"),
        ("demo_req_006", "demo_shl_6", "Sweaters", 15, "HIGH"),
        ("demo_req_007", "demo_shl_1", "Woollen Socks", 40, "MEDIUM"),
        ("demo_req_008", "demo_shl_2", "Woollen Socks", 30, "LOW"),
        ("demo_req_009", "demo_shl_3", "Winter Kits", 15, "CRITICAL"),
        ("demo_req_010", "demo_shl_4", "Winter Kits", 12, "HIGH"),
        ("demo_req_011", "demo_shl_5", "Blankets", 20, "HIGH"),
        ("demo_req_012", "demo_shl_6", "Winter Jackets", 12, "MEDIUM"),
    ]
    requests_by_id: Dict[str, Dict[str, Any]] = {}
    for idx, (rid, sid, item_type, req_qty, priority) in enumerate(request_specs):
        sh = shelters_by_id[sid]
        ts = _iso(10 - (idx % 9), hours_ago=(idx * 2) % 12)
        req = {
            **Keys.request(rid),
            **Keys.request_list_gsi("OPEN", priority, ts, rid),
            **Keys.request_shelter_gsi(sid, ts, rid),
            "entityType": "SHELTER_REQUEST",
            "requestId": rid,
            "shelterId": sid,
            "shelterName": sh["name"],
            "createdByUserId": sh["ownerUserId"],
            "itemType": item_type,
            "requestedQuantity": req_qty,
            "remainingQuantity": req_qty,
            "matchedQuantity": 0,
            "fulfilledQuantity": 0,
            "priority": priority,
            "location": sh["location"],
            "status": "OPEN",
            "isDemo": True,
            "createdAt": ts,
            "updatedAt": ts,
        }
        requests_by_id[rid] = req

    # 6. 16 Connected Volunteer Assignments & Delivery Records
    assignment_specs = [
        # (asg_id, don_id, req_id, vol_idx_or_None, qty, status)
        ("demo_asg_001", "demo_don_001", "demo_req_001", 0, 10, "DELIVERED"),
        ("demo_asg_002", "demo_don_001", "demo_req_001", 1, 10, "PICKED_UP"),
        ("demo_asg_003", "demo_don_001", "demo_req_001", 2, 10, "CLAIMED"),
        ("demo_asg_004", "demo_don_002", "demo_req_002", 3, 15, "DELIVERED"),
        ("demo_asg_005", "demo_don_002", "demo_req_002", 4, 10, "CLAIMED"),
        ("demo_asg_006", "demo_don_007", "demo_req_003", 5, 12, "DELIVERED"),
        ("demo_asg_007", "demo_don_007", "demo_req_003", 6, 8, "PICKED_UP"),
        ("demo_asg_008", "demo_don_008", "demo_req_004", 7, 10, "DELIVERED"),
        ("demo_asg_009", "demo_don_009", "demo_req_012", None, 8, "AVAILABLE"),
        ("demo_asg_010", "demo_don_013", "demo_req_005", 0, 12, "DELIVERED"),
        ("demo_asg_011", "demo_don_014", "demo_req_006", 1, 10, "PICKED_UP"),
        ("demo_asg_012", "demo_don_019", "demo_req_007", 2, 20, "DELIVERED"),
        ("demo_asg_013", "demo_don_020", "demo_req_008", None, 15, "AVAILABLE"),
        ("demo_asg_014", "demo_don_025", "demo_req_009", 3, 10, "DELIVERED"),
        ("demo_asg_015", "demo_don_026", "demo_req_010", 4, 8, "CLAIMED"),
        ("demo_asg_016", "demo_don_003", "demo_req_011", 5, 12, "PICKED_UP"),
    ]

    for idx, (aid, did, rid, vol_idx, qty, status) in enumerate(assignment_specs):
        don = donations_by_id[did]
        req = requests_by_id[rid]
        vol_id = VOLUNTEERS[vol_idx][0] if vol_idx is not None else None
        vol_name = VOLUNTEERS[vol_idx][1] if vol_idx is not None else None
        created_at = _iso(8 - (idx % 7), hours_ago=idx)
        updated_at = _iso(max(0, 7 - (idx % 7)), hours_ago=max(0, idx - 2))

        # Reconcile donation inventory quantities
        don["availableQuantity"] -= qty
        if status in ("AVAILABLE", "CLAIMED"):
            don["reservedQuantity"] += qty
        elif status == "PICKED_UP":
            don["pickedUpQuantity"] += qty
        elif status == "DELIVERED":
            don["deliveredQuantity"] += qty

        # Reconcile request quantities
        req["remainingQuantity"] -= qty
        req["matchedQuantity"] += qty
        if status == "DELIVERED":
            req["fulfilledQuantity"] += qty

        asg: Dict[str, Any] = {
            **Keys.assignment(aid),
            **Keys.assignment_list_gsi(status, created_at, aid),
            **Keys.assignment_volunteer_gsi(vol_id, created_at, aid),
            "entityType": "ASSIGNMENT",
            "assignmentId": aid,
            "donationId": did,
            "donorId": don["donorId"],
            "donorName": don["donorName"],
            "requestId": rid,
            "shelterId": req["shelterId"],
            "shelterName": req["shelterName"],
            "itemType": don["itemType"],
            "allocatedQuantity": qty,
            "priority": req["priority"],
            "pickupLocation": don["pickupLocation"],
            "dropoffLocation": req["location"],
            "status": status,
            "volunteerId": vol_id,
            "volunteerName": vol_name,
            "isDemo": True,
            "createdAt": created_at,
            "updatedAt": updated_at,
        }
        if status in ("CLAIMED", "PICKED_UP", "DELIVERED"):
            asg["claimedAt"] = created_at
        if status in ("PICKED_UP", "DELIVERED"):
            asg["pickedUpAt"] = updated_at
        if status == "DELIVERED":
            asg["deliveredAt"] = updated_at
        items.append(asg)

    # Finalize donation statuses & GSI1SK
    for did, don in donations_by_id.items():
        assert (
            don["quantity"]
            == don["availableQuantity"]
            + don["reservedQuantity"]
            + don["pickedUpQuantity"]
            + don["deliveredQuantity"]
        ), f"Invariant broken for {did}"
        if don["deliveredQuantity"] >= don["quantity"]:
            st = "DELIVERED"
        elif don["pickedUpQuantity"] > 0 and don["availableQuantity"] == 0 and don["reservedQuantity"] == 0:
            st = "PICKED_UP"
        elif don["availableQuantity"] == 0:
            st = "RESERVED"
        elif don["availableQuantity"] < don["quantity"]:
            st = "PARTIALLY_RESERVED"
        else:
            st = "AVAILABLE"
        don["status"] = st
        don["GSI1SK"] = f"{st}#{don['createdAt']}#{did}"
        items.append(don)

    # Finalize request statuses & GSI1SK
    from src.db.keys import PRIORITY_RANK

    for rid, req in requests_by_id.items():
        if req["fulfilledQuantity"] >= req["requestedQuantity"]:
            st = "FULFILLED"
        elif req["remainingQuantity"] == 0:
            st = "MATCHED"
        elif req["matchedQuantity"] > 0:
            st = "PARTIALLY_MATCHED"
        else:
            st = "OPEN"
        req["status"] = st
        req["GSI1SK"] = f"{st}#{PRIORITY_RANK.get(req['priority'], '9')}#{req['createdAt']}#{rid}"
        items.append(req)

    return items


def _to_ddb_attr(value: Any) -> Dict[str, Any]:
    if value is None:
        return {"NULL": True}
    if isinstance(value, bool):
        return {"BOOL": value}
    if isinstance(value, (int, float)):
        return {"N": str(value)}
    if isinstance(value, str):
        return {"S": value}
    if isinstance(value, dict):
        return {"M": {k: _to_ddb_attr(v) for k, v in value.items()}}
    if isinstance(value, list):
        return {"L": [_to_ddb_attr(v) for v in value]}
    return {"S": str(value)}


def _write_via_aws_cli(table_name: str, region: str, items: List[Dict[str, Any]]) -> None:
    chunk_size = 25
    for i in range(0, len(items), chunk_size):
        chunk = items[i : i + chunk_size]
        payload = {
            table_name: [
                {"PutRequest": {"Item": {k: _to_ddb_attr(v) for k, v in it.items()}}}
                for it in chunk
            ]
        }
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tmp:
            json.dump(payload, tmp)
            tmp_path = tmp.name
        try:
            res = subprocess.run(
                [
                    "aws", "dynamodb", "batch-write-item",
                    "--region", region,
                    "--request-items", f"file://{tmp_path}",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            if res.returncode != 0:
                raise RuntimeError(f"aws dynamodb batch-write-item failed: {res.stderr}")
        finally:
            os.remove(tmp_path)


def _clear_via_aws_cli(table_name: str, region: str) -> int:
    scan = subprocess.run(
        [
            "aws", "dynamodb", "scan",
            "--region", region,
            "--table-name", table_name,
            "--filter-expression", "isDemo = :t",
            "--expression-attribute-values", json.dumps({":t": {"BOOL": True}}),
            "--projection-expression", "PK, SK",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    rows = json.loads(scan.stdout).get("Items", [])
    if not rows:
        return 0
    for i in range(0, len(rows), 25):
        chunk = rows[i : i + 25]
        payload = {table_name: [{"DeleteRequest": {"Key": r}} for r in chunk]}
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tmp:
            json.dump(payload, tmp)
            tmp_path = tmp.name
        try:
            subprocess.run(
                [
                    "aws", "dynamodb", "batch-write-item",
                    "--region", region,
                    "--request-items", f"file://{tmp_path}",
                ],
                capture_output=True,
                text=True,
                check=True,
            )
        finally:
            os.remove(tmp_path)
    return len(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed WarmLink DynamoDB with realistic Hyderabad demo data")
    parser.add_argument("--table", default=os.environ.get("DYNAMODB_TABLE", "warmlink-dev"))
    parser.add_argument("--region", default=os.environ.get("AWS_REGION", "ap-south-1"))
    parser.add_argument("--clear", action="store_true", help="Delete only demo records (isDemo=True)")
    parser.add_argument("--dry-run", action="store_true", help="Validate & summarize without writing")
    args = parser.parse_args()

    if args.clear:
        deleted = _clear_via_aws_cli(args.table, args.region)
        print(f"Cleared {deleted} demo items from {args.table} ({args.region}).")
        return

    items = build_demo_items()
    counts: Dict[str, int] = {}
    for it in items:
        et = it["entityType"]
        counts[et] = counts.get(et, 0) + 1

    print(f"Prepared {len(items)} deterministic demo records: {counts}")
    if args.dry_run:
        return

    try:
        import boto3  # type: ignore

        dynamodb = boto3.resource("dynamodb", region_name=args.region)
        table = dynamodb.Table(args.table)
        with table.batch_writer() as batch:
            for it in items:
                batch.put_item(Item=it)
    except ImportError:
        _write_via_aws_cli(args.table, args.region, items)

    print(f"Seeded {len(items)} demo records into {args.table} ({args.region}).")


if __name__ == "__main__":
    main()
