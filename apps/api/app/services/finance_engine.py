"""Signature dat cho cho financial engine thuan Python (khong chay logic MVP o M0).

Developer B trien khai tinh toan thuan so nguyen va test golden cases trong nhiem vu MVP B1.
"""

from app.schemas.simulate import SimulateRequest, SimulationResult


def simulate_cashflow(_payload: SimulateRequest, _request_id: str) -> SimulationResult:
    """Placeholder M0 cho bo mo phong 5 phuong an dong tien."""
    raise NotImplementedError("Financial engine se duoc trien khai o nhiem vu MVP B1.")
