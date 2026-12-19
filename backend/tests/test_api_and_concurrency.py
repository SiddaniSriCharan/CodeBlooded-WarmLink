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

    def test_multi_assignment_partial_pickup_and_full_delivery(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "d3@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "s3@ex.com", "role": "Shelter"})
        _, sh = invoke("POST", "/shelters", {"name": "Sh3", "area": "Delhi"}, token=sh_u["token"])
        _, don = invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 10}, token=donor["token"])
        don_id = don["donation"]["donationId"]
        self.assertEqual(don["donation"]["pickedUpQuantity"], 0)

        _, req1 = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 5
        }, token=sh_u["token"])
        _, req2 = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 5
        }, token=sh_u["token"])

        _, m1 = invoke("POST", "/matches", {
            "donationId": don_id, "requestId": req1["request"]["requestId"], "quantity": 5
        }, token=sh_u["token"])
        _, m2 = invoke("POST", "/matches", {
            "donationId": don_id, "requestId": req2["request"]["requestId"], "quantity": 5
        }, token=sh_u["token"])
        asg1_id = m1["assignments"][0]["assignmentId"]
        asg2_id = m2["assignments"][0]["assignmentId"]

        _, v1 = invoke("POST", "/volunteers", {"name": "V1", "email": "v1m@ex.com", "phone": "111"})
        _, v2 = invoke("POST", "/volunteers", {"name": "V2", "email": "v2m@ex.com", "phone": "222"})

        # First assignment claimed and picked up -> donation stays RESERVED
        invoke("POST", f"/assignments/{asg1_id}/claim", {}, token=v1["token"])
        c, _ = invoke("PATCH", f"/assignments/{asg1_id}/status", {"status": "PICKED_UP"}, token=v1["token"])
        self.assertEqual(c, 200)

        _, don_after_p1 = invoke("GET", f"/donations/{don_id}")
        self.assertEqual(don_after_p1["donation"]["status"], "RESERVED")
        self.assertEqual(don_after_p1["donation"]["pickedUpQuantity"], 5)

        _, reserved_list = invoke("GET", "/donations", qs={"status": "RESERVED"})
        self.assertEqual(len(reserved_list["donations"]), 1)
        _, picked_list = invoke("GET", "/donations", qs={"status": "PICKED_UP"})
        self.assertEqual(len(picked_list["donations"]), 0)

        # Second assignment claimed and picked up -> donation transitions to PICKED_UP
        invoke("POST", f"/assignments/{asg2_id}/claim", {}, token=v2["token"])
        c, _ = invoke("PATCH", f"/assignments/{asg2_id}/status", {"status": "PICKED_UP"}, token=v2["token"])
        self.assertEqual(c, 200)

        _, don_after_p2 = invoke("GET", f"/donations/{don_id}")
        self.assertEqual(don_after_p2["donation"]["status"], "PICKED_UP")
        self.assertEqual(don_after_p2["donation"]["pickedUpQuantity"], 10)

        # First delivery -> donation stays PICKED_UP; second delivery -> DELIVERED
        invoke("PATCH", f"/assignments/{asg1_id}/status", {"status": "DELIVERED"}, token=v1["token"])
        _, don_after_d1 = invoke("GET", f"/donations/{don_id}")
        self.assertEqual(don_after_d1["donation"]["status"], "PICKED_UP")
        self.assertEqual(don_after_d1["donation"]["deliveredQuantity"], 5)

        invoke("PATCH", f"/assignments/{asg2_id}/status", {"status": "DELIVERED"}, token=v2["token"])
        _, don_after_d2 = invoke("GET", f"/donations/{don_id}")
        self.assertEqual(don_after_d2["donation"]["status"], "DELIVERED")
        self.assertEqual(don_after_d2["donation"]["deliveredQuantity"], 10)

    def test_partial_reservation_pickup_and_delivery_keeps_partially_reserved(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "d4@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "s4@ex.com", "role": "Shelter"})
        _, sh = invoke("POST", "/shelters", {"name": "Sh4", "area": "Delhi"}, token=sh_u["token"])
        _, don = invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 10}, token=donor["token"])
        don_id = don["donation"]["donationId"]

        _, req = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 4
        }, token=sh_u["token"])
        _, m = invoke("POST", "/matches", {
            "donationId": don_id, "requestId": req["request"]["requestId"], "quantity": 4
        }, token=sh_u["token"])
        asg_id = m["assignments"][0]["assignmentId"]

        _, vol = invoke("POST", "/volunteers", {"name": "V", "email": "vp@ex.com", "phone": "333"})
        invoke("POST", f"/assignments/{asg_id}/claim", {}, token=vol["token"])
        invoke("PATCH", f"/assignments/{asg_id}/status", {"status": "PICKED_UP"}, token=vol["token"])

        _, don_picked = invoke("GET", f"/donations/{don_id}")
        self.assertEqual(don_picked["donation"]["status"], "PARTIALLY_RESERVED")
        self.assertEqual(don_picked["donation"]["pickedUpQuantity"], 4)

        invoke("PATCH", f"/assignments/{asg_id}/status", {"status": "DELIVERED"}, token=vol["token"])
        _, don_delivered = invoke("GET", f"/donations/{don_id}")
        self.assertEqual(don_delivered["donation"]["status"], "PARTIALLY_RESERVED")
        self.assertEqual(don_delivered["donation"]["deliveredQuantity"], 4)
        self.assertEqual(don_delivered["donation"]["availableQuantity"], 6)

    def test_concurrent_pickup_updates_do_not_double_increment_picked_up_quantity(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "d5@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "s5@ex.com", "role": "Shelter"})
        _, sh = invoke("POST", "/shelters", {"name": "Sh5", "area": "Delhi"}, token=sh_u["token"])
        _, don = invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 10}, token=donor["token"])
        don_id = don["donation"]["donationId"]

        _, req = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 10
        }, token=sh_u["token"])
        _, m = invoke("POST", "/matches", {
            "donationId": don_id, "requestId": req["request"]["requestId"], "quantity": 10
        }, token=sh_u["token"])
        asg_id = m["assignments"][0]["assignmentId"]

        _, vol = invoke("POST", "/volunteers", {"name": "V", "email": "vc@ex.com", "phone": "444"})
        invoke("POST", f"/assignments/{asg_id}/claim", {}, token=vol["token"])

        def attempt_pickup(_):
            return invoke("PATCH", f"/assignments/{asg_id}/status", {"status": "PICKED_UP"}, token=vol["token"])

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(attempt_pickup, [1, 2]))

        codes = sorted([r[0] for r in results])
        self.assertEqual(codes, [200, 409])

        _, don_after = invoke("GET", f"/donations/{don_id}")
        self.assertEqual(don_after["donation"]["pickedUpQuantity"], 10)
        self.assertEqual(don_after["donation"]["status"], "PICKED_UP")

    def test_concurrent_sibling_pickup_updates_correctly_transition_donation(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "d6@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "s6@ex.com", "role": "Shelter"})
        _, sh = invoke("POST", "/shelters", {"name": "Sh6", "area": "Delhi"}, token=sh_u["token"])
        _, don = invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 10}, token=donor["token"])
        don_id = don["donation"]["donationId"]

        _, req1 = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 5
        }, token=sh_u["token"])
        _, req2 = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 5
        }, token=sh_u["token"])

        _, m1 = invoke("POST", "/matches", {
            "donationId": don_id, "requestId": req1["request"]["requestId"], "quantity": 5
        }, token=sh_u["token"])
        _, m2 = invoke("POST", "/matches", {
            "donationId": don_id, "requestId": req2["request"]["requestId"], "quantity": 5
        }, token=sh_u["token"])
        asg1_id = m1["assignments"][0]["assignmentId"]
        asg2_id = m2["assignments"][0]["assignmentId"]

        _, v1 = invoke("POST", "/volunteers", {"name": "V1", "email": "vs1@ex.com", "phone": "555"})
        _, v2 = invoke("POST", "/volunteers", {"name": "V2", "email": "vs2@ex.com", "phone": "666"})
        invoke("POST", f"/assignments/{asg1_id}/claim", {}, token=v1["token"])
        invoke("POST", f"/assignments/{asg2_id}/claim", {}, token=v2["token"])

        def do_pickup(pair):
            aid, tok = pair
            return invoke("PATCH", f"/assignments/{aid}/status", {"status": "PICKED_UP"}, token=tok)

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(do_pickup, [(asg1_id, v1["token"]), (asg2_id, v2["token"])]))

        self.assertEqual([r[0] for r in results], [200, 200])

        _, don_after = invoke("GET", f"/donations/{don_id}")
        self.assertEqual(don_after["donation"]["pickedUpQuantity"], 10)
        self.assertEqual(don_after["donation"]["status"], "PICKED_UP")

    def test_concurrent_sibling_delivery_updates_correctly_transition_donation_and_request(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "d7@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "s7@ex.com", "role": "Shelter"})
        _, sh = invoke("POST", "/shelters", {"name": "Sh7", "area": "Delhi"}, token=sh_u["token"])
        _, don = invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 10}, token=donor["token"])
        don_id = don["donation"]["donationId"]

        _, req = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 10
        }, token=sh_u["token"])
        req_id = req["request"]["requestId"]

        _, m1 = invoke("POST", "/matches", {
            "donationId": don_id, "requestId": req_id, "quantity": 5
        }, token=sh_u["token"])
        _, m2 = invoke("POST", "/matches", {
            "donationId": don_id, "requestId": req_id, "quantity": 5
        }, token=sh_u["token"])
        asg1_id = m1["assignments"][0]["assignmentId"]
        asg2_id = m2["assignments"][0]["assignmentId"]

        _, v1 = invoke("POST", "/volunteers", {"name": "V1", "email": "vd1@ex.com", "phone": "777"})
        _, v2 = invoke("POST", "/volunteers", {"name": "V2", "email": "vd2@ex.com", "phone": "888"})
        invoke("POST", f"/assignments/{asg1_id}/claim", {}, token=v1["token"])
        invoke("POST", f"/assignments/{asg2_id}/claim", {}, token=v2["token"])
        invoke("PATCH", f"/assignments/{asg1_id}/status", {"status": "PICKED_UP"}, token=v1["token"])
        invoke("PATCH", f"/assignments/{asg2_id}/status", {"status": "PICKED_UP"}, token=v2["token"])

        def do_deliver(pair):
            aid, tok = pair
            return invoke("PATCH", f"/assignments/{aid}/status", {"status": "DELIVERED"}, token=tok)

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(do_deliver, [(asg1_id, v1["token"]), (asg2_id, v2["token"])]))

        self.assertEqual([r[0] for r in results], [200, 200])

        _, don_after = invoke("GET", f"/donations/{don_id}")
        self.assertEqual(don_after["donation"]["deliveredQuantity"], 10)
        self.assertEqual(don_after["donation"]["status"], "DELIVERED")

        _, req_after = invoke("GET", f"/requests/{req_id}")
        self.assertEqual(req_after["request"]["fulfilledQuantity"], 10)
        self.assertEqual(req_after["request"]["status"], "FULFILLED")


if __name__ == "__main__":
    unittest.main()
