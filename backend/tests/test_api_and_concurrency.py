import json
import os
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ["USE_IN_MEMORY_DB"] = "true"
os.environ["JWT_SECRET"] = "test-secret-key-for-warmlink-python-suite"

from src.db.client import reset_in_memory_db  # noqa: E402
from src.handlers.router import handler  # noqa: E402


def invoke(method: str, path: str, body=None, token: str = None, qs: dict = None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    event = {
        "rawPath": path,
        "path": path,
        "httpMethod": method,
        "headers": headers,
        "queryStringParameters": qs or {},
        "body": json.dumps(body) if body is not None else "",
        "isBase64Encoded": False,
        "requestContext": {"http": {"method": method}, "requestId": "test-req"},
    }
    res = handler(event)
    return res["statusCode"], json.loads(res["body"]) if res.get("body") else {}


class WarmLinkPythonBackendTests(unittest.TestCase):
    def setUp(self) -> None:
        reset_in_memory_db()

    def test_health_and_cors(self):
        code, body = invoke("GET", "/health")
        self.assertEqual(code, 200)
        self.assertTrue(body["success"])
        self.assertEqual(body["runtime"], "python")

        opt_res = handler({"rawPath": "/donations", "httpMethod": "OPTIONS"})
        self.assertEqual(opt_res["statusCode"], 204)
        self.assertEqual(opt_res["headers"]["Access-Control-Allow-Origin"], "*")

    def test_end_to_end_workflow_and_rbac(self):
        # 1. Register Donor, Shelter, Volunteer, Admin
        c, donor = invoke("POST", "/users", {
            "name": "Alice Donor", "email": "alice@example.com", "role": "Donor", "password": "secret123"
        })
        self.assertEqual(c, 201)
        donor_token = donor["token"]

        c, shelter_usr = invoke("POST", "/users", {
            "name": "Bob Shelter", "email": "bob@example.com", "role": "Shelter", "password": "secret123"
        })
        self.assertEqual(c, 201)
        shelter_token = shelter_usr["token"]

        c, vol1 = invoke("POST", "/volunteers", {
            "name": "Charlie Vol", "email": "charlie@example.com", "phone": "9999999999", "password": "secret123"
        })
        self.assertEqual(c, 201)
        vol1_token = vol1["token"]

        c, admin = invoke("POST", "/users", {
            "name": "Admin User", "email": "admin@example.com", "role": "Admin", "password": "secret123"
        })
        self.assertEqual(c, 201)
        admin_token = admin["token"]

        # Login check
        c, login_res = invoke("POST", "/auth/login", {"email": "alice@example.com", "password": "secret123"})
        self.assertEqual(c, 200)
        self.assertIn("token", login_res)

        # RBAC: Donor cannot access admin dashboard
        c, _ = invoke("GET", "/dashboard/stats", token=donor_token)
        self.assertEqual(c, 403)

        # 2. Donor creates donation
        c, don_res = invoke("POST", "/donations", {
            "itemType": "blankets", "quantity": 20, "pickupLocation": "North Delhi"
        }, token=donor_token)
        self.assertEqual(c, 201)
        donation_id = don_res["donation"]["donationId"]
        self.assertEqual(don_res["donation"]["itemType"], "Blankets")

        # 3. Shelter creates shelter & critical request
        c, sh_res = invoke("POST", "/shelters", {
            "name": "Hope Shelter", "area": "North Delhi", "capacity": "100"
        }, token=shelter_token)
        self.assertEqual(c, 201)
        shelter_id = sh_res["shelter"]["shelterId"]

        c, req_res = invoke("POST", "/requests", {
            "shelterId": shelter_id, "itemType": "Blankets", "requestedQuantity": 15, "priority": "CRITICAL"
        }, token=shelter_token)
        self.assertEqual(c, 201)
        request_id = req_res["request"]["requestId"]

        # 4. Preview & commit matches
        c, prev = invoke("GET", "/matches", token=admin_token)
        self.assertEqual(c, 200)
        self.assertEqual(prev["count"], 1)
        self.assertEqual(prev["matches"][0]["allocatedQuantity"], 15)

        c, committed = invoke("POST", "/matches", {}, token=admin_token)
        self.assertEqual(c, 201)
        self.assertEqual(committed["count"], 1)
        assignment_id = committed["assignments"][0]["assignmentId"]

        # Verify donation remaining availableQuantity = 5
        c, don_after = invoke("GET", f"/donations/{donation_id}")
        self.assertEqual(don_after["donation"]["availableQuantity"], 5)
        self.assertEqual(don_after["donation"]["status"], "PARTIALLY_RESERVED")

        # 5. Volunteer claims, picks up, and delivers
        c, claimed = invoke("POST", f"/assignments/{assignment_id}/claim", {}, token=vol1_token)
        self.assertEqual(c, 200)
        self.assertEqual(claimed["assignment"]["status"], "CLAIMED")

        c, picked = invoke("PATCH", f"/assignments/{assignment_id}/status", {"status": "PICKED_UP"}, token=vol1_token)
        self.assertEqual(c, 200)
        self.assertEqual(picked["assignment"]["status"], "PICKED_UP")

        c, delivered = invoke("PATCH", f"/assignments/{assignment_id}/status", {"status": "DELIVERED"}, token=vol1_token)
        self.assertEqual(c, 200)
        self.assertEqual(delivered["assignment"]["status"], "DELIVERED")

        # 6. Admin dashboard stats & public impact
        c, stats = invoke("GET", "/dashboard/stats", token=admin_token)
        self.assertEqual(c, 200)
        self.assertEqual(stats["stats"]["totalDeliveredSupplies"], 15)

        c, impact = invoke("GET", "/impact")
        self.assertEqual(c, 200)
        self.assertEqual(impact["impact"]["totalDeliveredSupplies"], 15)

    def test_concurrent_volunteer_claims_only_one_succeeds(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "d@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "s@ex.com", "role": "Shelter"})
        _, sh = invoke("POST", "/shelters", {"name": "Sh", "area": "Delhi"}, token=sh_u["token"])
        _, don = invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 20}, token=donor["token"])
        _, req = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 12
        }, token=sh_u["token"])
        _, match_res = invoke("POST", "/matches", {
            "donationId": don["donation"]["donationId"],
            "requestId": req["request"]["requestId"],
            "quantity": 12,
        }, token=sh_u["token"])
        asg_id = match_res["assignments"][0]["assignmentId"]

        _, v1 = invoke("POST", "/volunteers", {"name": "V1", "email": "v1@ex.com", "phone": "111"})
        _, v2 = invoke("POST", "/volunteers", {"name": "V2", "email": "v2@ex.com", "phone": "222"})

        def attempt_claim(tok):
            return invoke("POST", f"/assignments/{asg_id}/claim", {}, token=tok)

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(attempt_claim, [v1["token"], v2["token"]]))

        codes = sorted([r[0] for r in results])
        self.assertEqual(codes, [200, 409])

    def test_concurrent_match_allocation_prevents_overbooking(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "d2@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "s2@ex.com", "role": "Shelter"})
        _, sh = invoke("POST", "/shelters", {"name": "Sh2", "area": "Delhi"}, token=sh_u["token"])
        _, don = invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 20}, token=donor["token"])
        _, req1 = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 12
        }, token=sh_u["token"])
        _, req2 = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 15
        }, token=sh_u["token"])

        don_id = don["donation"]["donationId"]

        def attempt_match(req_qty):
            rid, qty = req_qty
            return invoke("POST", "/matches", {
                "donationId": don_id, "requestId": rid, "quantity": qty
            }, token=sh_u["token"])

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(attempt_match, [
                (req1["request"]["requestId"], 12),
                (req2["request"]["requestId"], 15),
            ]))

        codes = sorted([r[0] for r in results])
        self.assertEqual(codes, [201, 409])


if __name__ == "__main__":
    unittest.main()
