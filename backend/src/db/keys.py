from typing import Any, Dict, Optional

PRIORITY_RANK: Dict[str, str] = {
    "CRITICAL": "1",
    "HIGH": "2",
    "MEDIUM": "3",
    "LOW": "4",
}

INTERNAL_FIELDS = {
    "PK",
    "SK",
    "GSI1PK",
    "GSI1SK",
    "GSI2PK",
    "GSI2SK",
    "entityType",
    "passwordHash",
}


class Keys:
    @staticmethod
    def user(user_id: str) -> Dict[str, str]:
        return {"PK": f"USER#{user_id}", "SK": "PROFILE"}

    @staticmethod
    def user_email_gsi(email: str) -> Dict[str, str]:
        return {"GSI1PK": f"EMAIL#{email.lower()}", "GSI1SK": "USER"}

    @staticmethod
    def user_role_gsi(role: str, created_at: str, user_id: str) -> Dict[str, str]:
        return {"GSI2PK": f"ROLE#{role}", "GSI2SK": f"USER#{created_at}#{user_id}"}

    @staticmethod
    def donation(donation_id: str) -> Dict[str, str]:
        return {"PK": f"DONATION#{donation_id}", "SK": "METADATA"}

    @staticmethod
    def donation_list_gsi(status: str, created_at: str, donation_id: str) -> Dict[str, str]:
        return {"GSI1PK": "DONATIONS#ALL", "GSI1SK": f"{status}#{created_at}#{donation_id}"}

    @staticmethod
    def donation_donor_gsi(donor_id: str, created_at: str, donation_id: str) -> Dict[str, str]:
        return {"GSI2PK": f"DONOR#{donor_id}", "GSI2SK": f"DONATION#{created_at}#{donation_id}"}

    @staticmethod
    def shelter(shelter_id: str) -> Dict[str, str]:
        return {"PK": f"SHELTER#{shelter_id}", "SK": "METADATA"}

    @staticmethod
    def shelter_list_gsi(created_at: str, shelter_id: str) -> Dict[str, str]:
        return {"GSI1PK": "SHELTERS#ALL", "GSI1SK": f"{created_at}#{shelter_id}"}

    @staticmethod
    def shelter_owner_gsi(owner_user_id: str, shelter_id: str) -> Dict[str, str]:
        return {"GSI2PK": f"OWNER#{owner_user_id}", "GSI2SK": f"SHELTER#{shelter_id}"}

    @staticmethod
    def request(request_id: str) -> Dict[str, str]:
        return {"PK": f"REQUEST#{request_id}", "SK": "METADATA"}

    @staticmethod
    def request_list_gsi(status: str, priority: str, created_at: str, request_id: str) -> Dict[str, str]:
        rank = PRIORITY_RANK.get(priority, "9")
        return {"GSI1PK": "REQUESTS#ALL", "GSI1SK": f"{status}#{rank}#{created_at}#{request_id}"}

    @staticmethod
    def request_shelter_gsi(shelter_id: str, created_at: str, request_id: str) -> Dict[str, str]:
        return {"GSI2PK": f"SHELTER#{shelter_id}", "GSI2SK": f"REQUEST#{created_at}#{request_id}"}

    @staticmethod
    def assignment(assignment_id: str) -> Dict[str, str]:
        return {"PK": f"ASSIGNMENT#{assignment_id}", "SK": "METADATA"}

    @staticmethod
    def assignment_list_gsi(status: str, created_at: str, assignment_id: str) -> Dict[str, str]:
        return {"GSI1PK": "ASSIGNMENTS#ALL", "GSI1SK": f"{status}#{created_at}#{assignment_id}"}

    @staticmethod
    def assignment_volunteer_gsi(volunteer_id: Optional[str], created_at: str, assignment_id: str) -> Dict[str, str]:
        return {
            "GSI2PK": f"VOLUNTEER#{volunteer_id}" if volunteer_id else "VOLUNTEER#UNASSIGNED",
            "GSI2SK": f"ASSIGNMENT#{created_at}#{assignment_id}",
        }

    @staticmethod
    def contact(contact_id: str) -> Dict[str, str]:
        return {"PK": f"CONTACT#{contact_id}", "SK": "METADATA"}

    @staticmethod
    def contact_list_gsi(created_at: str, contact_id: str) -> Dict[str, str]:
        return {"GSI1PK": "CONTACTS#ALL", "GSI1SK": f"{created_at}#{contact_id}"}


def sanitize_item(item: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not item:
        return None
    return {k: v for k, v in item.items() if k not in INTERNAL_FIELDS}
