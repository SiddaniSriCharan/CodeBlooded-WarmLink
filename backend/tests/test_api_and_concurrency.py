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

    def test_matching_priority_ordering_under_scarcity(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "dp@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "sp@ex.com", "role": "Shelter"})
        _, admin = invoke("POST", "/users", {"name": "A", "email": "ap@ex.com", "role": "Admin"})
        _, sh = invoke("POST", "/shelters", {"name": "ShP", "area": "Delhi"}, token=sh_u["token"])
        sh_id = sh["shelter"]["shelterId"]

        invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 10}, token=donor["token"])
        _, req_low = invoke("POST", "/requests", {
            "shelterId": sh_id, "itemType": "Blankets", "requestedQuantity": 10, "priority": "LOW"
        }, token=sh_u["token"])
        _, req_med = invoke("POST", "/requests", {
            "shelterId": sh_id, "itemType": "Blankets", "requestedQuantity": 10, "priority": "MEDIUM"
        }, token=sh_u["token"])
        _, req_crit = invoke("POST", "/requests", {
            "shelterId": sh_id, "itemType": "Blankets", "requestedQuantity": 10, "priority": "CRITICAL"
        }, token=sh_u["token"])

        c, prev = invoke("GET", "/matches", token=admin["token"])
        self.assertEqual(c, 200)
        self.assertEqual(prev["count"], 1)
        self.assertEqual(prev["matches"][0]["requestId"], req_crit["request"]["requestId"])
        self.assertEqual(prev["matches"][0]["allocatedQuantity"], 10)

        c, committed = invoke("POST", "/matches", {}, token=admin["token"])
        self.assertEqual(c, 201)
        self.assertEqual(committed["assignments"][0]["requestId"], req_crit["request"]["requestId"])

        _, low_after = invoke("GET", f"/requests/{req_low['request']['requestId']}")
        _, med_after = invoke("GET", f"/requests/{req_med['request']['requestId']}")
        self.assertEqual(low_after["request"]["status"], "OPEN")
        self.assertEqual(med_after["request"]["status"], "OPEN")

    def test_matching_location_scoring_preference(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "dl@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "sl@ex.com", "role": "Shelter"})
        _, admin = invoke("POST", "/users", {"name": "A", "email": "al@ex.com", "role": "Admin"})
        _, sh = invoke("POST", "/shelters", {"name": "ShL", "area": "North Delhi"}, token=sh_u["token"])
        sh_id = sh["shelter"]["shelterId"]

        _, d_diff = invoke("POST", "/donations", {
            "itemType": "Blankets", "quantity": 10, "pickupLocation": "Mumbai"
        }, token=donor["token"])
        _, d_near = invoke("POST", "/donations", {
            "itemType": "Blankets", "quantity": 10, "pickupLocation": "South Delhi"
        }, token=donor["token"])
        _, d_exact = invoke("POST", "/donations", {
            "itemType": "Blankets", "quantity": 10, "pickupLocation": "North Delhi"
        }, token=donor["token"])

        _, req = invoke("POST", "/requests", {
            "shelterId": sh_id, "itemType": "Blankets", "requestedQuantity": 25,
            "priority": "HIGH", "location": "North Delhi"
        }, token=sh_u["token"])

        c, prev = invoke("GET", "/matches", token=admin["token"])
        self.assertEqual(c, 200)
        self.assertEqual(prev["count"], 3)
        self.assertEqual(prev["matches"][0]["donationId"], d_exact["donation"]["donationId"])
        self.assertEqual(prev["matches"][1]["donationId"], d_near["donation"]["donationId"])
        self.assertEqual(prev["matches"][2]["donationId"], d_diff["donation"]["donationId"])
        self.assertGreater(prev["matches"][0]["score"], prev["matches"][1]["score"])
        self.assertGreater(prev["matches"][1]["score"], prev["matches"][2]["score"])
        self.assertEqual(req["request"]["requestId"], prev["matches"][0]["requestId"])

    def test_matching_item_type_aliases_and_mismatch_error(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "da@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "sa@ex.com", "role": "Shelter"})
        _, admin = invoke("POST", "/users", {"name": "A", "email": "aa@ex.com", "role": "Admin"})
        _, sh = invoke("POST", "/shelters", {"name": "ShA", "area": "Delhi"}, token=sh_u["token"])
        sh_id = sh["shelter"]["shelterId"]

        _, d_coat = invoke("POST", "/donations", {
            "itemType": "coat", "quantity": 10, "pickupLocation": "Delhi"
        }, token=donor["token"])
        _, d_sweater = invoke("POST", "/donations", {
            "itemType": "Sweaters", "quantity": 10, "pickupLocation": "Delhi"
        }, token=donor["token"])
        _, req_jacket = invoke("POST", "/requests", {
            "shelterId": sh_id, "itemType": "jackets", "requestedQuantity": 10, "priority": "HIGH"
        }, token=sh_u["token"])

        c, prev = invoke("GET", "/matches", token=admin["token"])
        self.assertEqual(c, 200)
        self.assertEqual(prev["count"], 1)
        self.assertEqual(prev["matches"][0]["donationId"], d_coat["donation"]["donationId"])
        self.assertEqual(prev["matches"][0]["itemType"], "Winter Jackets")

        c, mismatch = invoke("POST", "/matches", {
            "donationId": d_sweater["donation"]["donationId"],
            "requestId": req_jacket["request"]["requestId"],
            "quantity": 5,
        }, token=admin["token"])
        self.assertEqual(c, 400)
        self.assertFalse(mismatch["success"])

    def test_matching_multi_donation_fulfillment_for_single_request(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "dm@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "sm@ex.com", "role": "Shelter"})
        _, admin = invoke("POST", "/users", {"name": "A", "email": "am@ex.com", "role": "Admin"})
        _, sh = invoke("POST", "/shelters", {"name": "ShM", "area": "Delhi"}, token=sh_u["token"])

        invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 12}, token=donor["token"])
        invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 18}, token=donor["token"])
        _, req = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 25
        }, token=sh_u["token"])
        req_id = req["request"]["requestId"]

        c, committed = invoke("POST", "/matches", {}, token=admin["token"])
        self.assertEqual(c, 201)
        self.assertEqual(committed["count"], 2)
        total_alloc = sum(a["allocatedQuantity"] for a in committed["assignments"])
        self.assertEqual(total_alloc, 25)

        _, req_after = invoke("GET", f"/requests/{req_id}")
        self.assertEqual(req_after["request"]["remainingQuantity"], 0)
        self.assertEqual(req_after["request"]["matchedQuantity"], 25)
        self.assertEqual(req_after["request"]["status"], "MATCHED")

    def test_matching_rbac_enforcement(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "dr@ex.com", "role": "Donor"})
        _, vol = invoke("POST", "/volunteers", {"name": "V", "email": "vr@ex.com", "phone": "999"})

        c, _ = invoke("GET", "/matches")
        self.assertEqual(c, 401)

        c, _ = invoke("POST", "/matches", {}, token=donor["token"])
        self.assertEqual(c, 403)

        c, _ = invoke("POST", "/matches", {}, token=vol["token"])
        self.assertEqual(c, 403)

    def test_matching_validation_zero_negative_and_insufficient_stock(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "dv@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "sv@ex.com", "role": "Shelter"})
        _, admin = invoke("POST", "/users", {"name": "A", "email": "av@ex.com", "role": "Admin"})
        _, sh = invoke("POST", "/shelters", {"name": "ShV", "area": "Delhi"}, token=sh_u["token"])
        sh_id = sh["shelter"]["shelterId"]

        # Zero / negative donation and request quantities rejected with 400
        self.assertEqual(invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 0}, token=donor["token"])[0], 400)
        self.assertEqual(invoke("POST", "/donations", {"itemType": "Blankets", "quantity": -5}, token=donor["token"])[0], 400)
        self.assertEqual(invoke("POST", "/donations", {"itemType": "   ", "quantity": 5}, token=donor["token"])[0], 400)
        self.assertEqual(invoke("POST", "/requests", {"shelterId": sh_id, "itemType": "Blankets", "requestedQuantity": 0}, token=sh_u["token"])[0], 400)
        self.assertEqual(invoke("POST", "/requests", {"shelterId": sh_id, "itemType": "Blankets", "requestedQuantity": -2}, token=sh_u["token"])[0], 400)

        # Insufficient stock on explicit match returns 409; zero quantity on match returns 400
        _, don = invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 5}, token=donor["token"])
        _, req = invoke("POST", "/requests", {"shelterId": sh_id, "itemType": "Blankets", "requestedQuantity": 10}, token=sh_u["token"])
        self.assertEqual(invoke("POST", "/matches", {
            "donationId": don["donation"]["donationId"],
            "requestId": req["request"]["requestId"],
            "quantity": 0,
        }, token=admin["token"])[0], 400)
        self.assertEqual(invoke("POST", "/matches", {
            "donationId": don["donation"]["donationId"],
            "requestId": req["request"]["requestId"],
            "quantity": 8,
        }, token=admin["token"])[0], 409)

    def test_matching_empty_locations_repeated_match_and_missing_fields(self):
        from src.config.env import get_config
        from src.db.client import get_doc_client
        from src.db.keys import Keys

        _, donor = invoke("POST", "/users", {"name": "D", "email": "de@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "se@ex.com", "role": "Shelter"})
        _, admin = invoke("POST", "/users", {"name": "A", "email": "ae@ex.com", "role": "Admin"})
        _, sh = invoke("POST", "/shelters", {"name": "ShE", "area": "Delhi"}, token=sh_u["token"])
        sh_id = sh["shelter"]["shelterId"]

        # Empty pickupLocation and fallback location still match cleanly
        _, don = invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 5, "pickupLocation": ""}, token=donor["token"])
        _, req = invoke("POST", "/requests", {"shelterId": sh_id, "itemType": "Blankets", "requestedQuantity": 5}, token=sh_u["token"])

        # Inject a malformed donation missing itemType to ensure preview_matches skips it safely
        cfg = get_config()
        doc = get_doc_client()
        doc.put_item(
            TableName=cfg.table_name,
            Item={
                **Keys.donation("don_malformed"),
                **Keys.donation_list_gsi("AVAILABLE", "2026-01-01T00:00:00Z", "don_malformed"),
                "donationId": "don_malformed",
                "availableQuantity": 5,
                "status": "AVAILABLE",
            },
        )

        c, prev = invoke("GET", "/matches", token=admin["token"])
        self.assertEqual(c, 200)
        self.assertEqual(prev["count"], 1)
        self.assertEqual(prev["matches"][0]["donationId"], don["donation"]["donationId"])

        # Commit match, then repeat auto-match (0 created) and explicit match (409)
        c, committed = invoke("POST", "/matches", {}, token=admin["token"])
        self.assertEqual(c, 201)
        self.assertEqual(committed["count"], 1)

        c, repeat_auto = invoke("POST", "/matches", {}, token=admin["token"])
        self.assertEqual(c, 201)
        self.assertEqual(repeat_auto["count"], 0)

        c, repeat_explicit = invoke("POST", "/matches", {
            "donationId": don["donation"]["donationId"],
            "requestId": req["request"]["requestId"],
        }, token=admin["token"])
        self.assertEqual(c, 409)

    def test_volunteer_assignment_rbac_and_ownership_enforcement(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "dva@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "sva@ex.com", "role": "Shelter"})
        _, sh = invoke("POST", "/shelters", {"name": "ShVA", "area": "Delhi"}, token=sh_u["token"])
        _, don = invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 10}, token=donor["token"])
        _, req = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 10
        }, token=sh_u["token"])
        _, m = invoke("POST", "/matches", {
            "donationId": don["donation"]["donationId"],
            "requestId": req["request"]["requestId"],
            "quantity": 10,
        }, token=sh_u["token"])
        asg_id = m["assignments"][0]["assignmentId"]

        _, vol_a = invoke("POST", "/volunteers", {"name": "Vol A", "email": "vola@ex.com", "phone": "111"})
        _, vol_b = invoke("POST", "/volunteers", {"name": "Vol B", "email": "volb@ex.com", "phone": "222"})

        # Donor and Shelter cannot claim assignments or update assignment status (403)
        self.assertEqual(invoke("POST", f"/assignments/{asg_id}/claim", {}, token=donor["token"])[0], 403)
        self.assertEqual(invoke("POST", f"/assignments/{asg_id}/claim", {}, token=sh_u["token"])[0], 403)
        self.assertEqual(invoke("PATCH", f"/assignments/{asg_id}/status", {"status": "PICKED_UP"}, token=donor["token"])[0], 403)
        self.assertEqual(invoke("PATCH", f"/assignments/{asg_id}/status", {"status": "PICKED_UP"}, token=sh_u["token"])[0], 403)

        # Volunteer A claims assignment
        self.assertEqual(invoke("POST", f"/assignments/{asg_id}/claim", {}, token=vol_a["token"])[0], 200)

        # Volunteer B cannot update Volunteer A's claimed assignment (403)
        self.assertEqual(
            invoke("PATCH", f"/assignments/{asg_id}/status", {"status": "PICKED_UP"}, token=vol_b["token"])[0],
            403,
        )

        # Volunteer B cannot access Volunteer A's assignments (403)
        self.assertEqual(
            invoke("GET", f"/volunteers/{vol_a['volunteer']['userId']}/assignments", token=vol_b["token"])[0],
            403,
        )

    def test_assignment_invalid_status_and_state_transitions(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "dvt@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "svt@ex.com", "role": "Shelter"})
        _, sh = invoke("POST", "/shelters", {"name": "ShVT", "area": "Delhi"}, token=sh_u["token"])
        _, don = invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 10}, token=donor["token"])
        _, req = invoke("POST", "/requests", {
            "shelterId": sh["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 10
        }, token=sh_u["token"])
        _, m = invoke("POST", "/matches", {
            "donationId": don["donation"]["donationId"],
            "requestId": req["request"]["requestId"],
            "quantity": 10,
        }, token=sh_u["token"])
        asg_id = m["assignments"][0]["assignmentId"]

        _, vol = invoke("POST", "/volunteers", {"name": "Vol T", "email": "volt@ex.com", "phone": "333"})
        _, admin = invoke("POST", "/users", {"name": "Admin T", "email": "admt@ex.com", "role": "Admin"})

        # AVAILABLE -> PICKED_UP rejected (403 for non-claiming volunteer, 409 for admin)
        self.assertEqual(
            invoke("PATCH", f"/assignments/{asg_id}/status", {"status": "PICKED_UP"}, token=vol["token"])[0],
            403,
        )
        self.assertEqual(
            invoke("PATCH", f"/assignments/{asg_id}/status", {"status": "PICKED_UP"}, token=admin["token"])[0],
            409,
        )

        # Claim assignment, then test invalid status (400) and skipped PICKED_UP (CLAIMED -> DELIVERED -> 409)
        self.assertEqual(invoke("POST", f"/assignments/{asg_id}/claim", {}, token=vol["token"])[0], 200)
        self.assertEqual(
            invoke("PATCH", f"/assignments/{asg_id}/status", {"status": "INVALID_STATE"}, token=vol["token"])[0],
            400,
        )
        self.assertEqual(
            invoke("PATCH", f"/assignments/{asg_id}/status", {"status": "DELIVERED"}, token=vol["token"])[0],
            409,
        )

    def test_public_impact_dashboard_metrics_and_backward_compatibility(self):
        _, donor = invoke("POST", "/users", {"name": "D", "email": "dimp@ex.com", "role": "Donor"})
        _, sh_u = invoke("POST", "/users", {"name": "S", "email": "simp@ex.com", "role": "Shelter"})

        # Register 3 shelters, only 1 will receive a DELIVERED assignment
        _, sh1 = invoke("POST", "/shelters", {"name": "Sh1", "area": "Delhi"}, token=sh_u["token"])
        _, sh2 = invoke("POST", "/shelters", {"name": "Sh2", "area": "Delhi"}, token=sh_u["token"])
        invoke("POST", "/shelters", {"name": "Sh3", "area": "Delhi"}, token=sh_u["token"])

        # Donate blankets (12 + 8 = 20) and jackets via aliases ("coat" 7 + "jackets" 5 = 12)
        _, d_b1 = invoke("POST", "/donations", {"itemType": "Blankets", "quantity": 12}, token=donor["token"])
        _, d_b2 = invoke("POST", "/donations", {"itemType": "blanket", "quantity": 8}, token=donor["token"])
        _, d_j1 = invoke("POST", "/donations", {"itemType": "coat", "quantity": 7}, token=donor["token"])
        invoke("POST", "/donations", {"itemType": "jackets", "quantity": 5}, token=donor["token"])

        # Requests for Sh1 and Sh2
        _, r1 = invoke("POST", "/requests", {
            "shelterId": sh1["shelter"]["shelterId"], "itemType": "Blankets", "requestedQuantity": 10
        }, token=sh_u["token"])
        _, r2 = invoke("POST", "/requests", {
            "shelterId": sh2["shelter"]["shelterId"], "itemType": "Winter Jackets", "requestedQuantity": 6
        }, token=sh_u["token"])

        # Match 2 assignments to Sh1 (will be DELIVERED by vol_delivered) and 1 to Sh2 (will stay CLAIMED by vol_active)
        _, m1 = invoke("POST", "/matches", {
            "donationId": d_b1["donation"]["donationId"], "requestId": r1["request"]["requestId"], "quantity": 6
        }, token=sh_u["token"])
        _, m2 = invoke("POST", "/matches", {
            "donationId": d_b2["donation"]["donationId"], "requestId": r1["request"]["requestId"], "quantity": 4
        }, token=sh_u["token"])
        _, m3 = invoke("POST", "/matches", {
            "donationId": d_j1["donation"]["donationId"], "requestId": r2["request"]["requestId"], "quantity": 6
        }, token=sh_u["token"])

        asg1 = m1["assignments"][0]["assignmentId"]
        asg2 = m2["assignments"][0]["assignmentId"]
        asg3 = m3["assignments"][0]["assignmentId"]

        _, vol_delivered = invoke("POST", "/volunteers", {"name": "VD", "email": "vd@ex.com", "phone": "111"})
        _, vol_active = invoke("POST", "/volunteers", {"name": "VA", "email": "va@ex.com", "phone": "222"})
        # Registered volunteer with no assignments
        invoke("POST", "/volunteers", {"name": "VI", "email": "vi@ex.com", "phone": "333"})

        # vol_delivered completes both asg1 and asg2 -> 2 DELIVERED assignments to 1 shelter (Sh1), total 10 units
        for aid in (asg1, asg2):
            invoke("POST", f"/assignments/{aid}/claim", {}, token=vol_delivered["token"])
            invoke("PATCH", f"/assignments/{aid}/status", {"status": "PICKED_UP"}, token=vol_delivered["token"])
            invoke("PATCH", f"/assignments/{aid}/status", {"status": "DELIVERED"}, token=vol_delivered["token"])

        # vol_active claims asg3 -> active volunteer (CLAIMED)
        invoke("POST", f"/assignments/{asg3}/claim", {}, token=vol_active["token"])

        c, res = invoke("GET", "/impact")
        self.assertEqual(c, 200)
        imp = res["impact"]

        # New metrics
        self.assertEqual(imp["totalBlanketsDonated"], 20)
        self.assertEqual(imp["totalJacketsDonated"], 12)
        self.assertEqual(imp["sheltersSupported"], 1)
        self.assertEqual(imp["successfulDeliveries"], 2)
        self.assertEqual(imp["activeVolunteers"], 1)

        # Backward-compatible fields
        self.assertEqual(imp["totalDonations"], 4)
        self.assertEqual(imp["totalDonatedItems"], 32)
        self.assertEqual(imp["totalShelters"], 3)
        self.assertEqual(imp["totalVolunteers"], 3)
        self.assertEqual(imp["totalDeliveredSupplies"], 10)
        self.assertIn("generatedAt", imp)


if __name__ == "__main__":
    unittest.main()
