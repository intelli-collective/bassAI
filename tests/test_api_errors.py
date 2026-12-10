"""S2 (M2) checks: every API error uses the C5 envelope. No Firebase, no Gemini."""
from fastapi.testclient import TestClient

from api.main import app

client = TestClient(app)


def _assert_error(res, status: int, code: str):
    assert res.status_code == status
    body = res.json()
    assert body["ok"] is False and body["data"] is None
    assert body["error"]["code"] == code
    assert isinstance(body["error"]["message"], str) and body["error"]["message"]


def test_health_uses_envelope():
    body = client.get("/health").json()
    assert body["ok"] is True and body["error"] is None and "mock_ai" in body["data"]


def test_missing_token_is_unauthenticated():
    _assert_error(client.post("/captures/demo/cap1/process"), 401, "unauthenticated")


def test_unknown_route_is_not_found():
    _assert_error(client.get("/no-such-route"), 404, "not_found")


def test_invalid_body_names_the_field():
    from api.common.auth import current_uid

    app.dependency_overrides[current_uid] = lambda: "test-user"
    try:
        res = client.post("/projects/demo/alerts/run", json={})
    finally:
        app.dependency_overrides.clear()
    _assert_error(res, 422, "invalid_request")
    assert res.json()["error"]["message"].startswith("date:")


def test_wrong_method_is_reported():
    _assert_error(client.get("/captures/demo/cap1/process"), 405, "method_not_allowed")
