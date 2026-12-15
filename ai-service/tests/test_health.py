from fastapi.testclient import TestClient

from app.main import app


def test_health_endpoint_returns_service_metadata() -> None:
    client = TestClient(app)
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["service"] == "pace-ai-engine"
    assert payload["status"] in {"ok", "degraded"}
    assert payload["capabilities"]["behaviour_learning"] == "pending_phase_5"
    assert payload["capabilities"]["goal_forecasting"] == "pending_phase_6"
