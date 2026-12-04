"""Foundation tests for CloudVault FastAPI app, health endpoint, CORS, and error handling."""

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

app = create_app()
client = TestClient(app)


def test_health_endpoint_returns_expected_payload() -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "application": "CloudVault",
    }
    assert "X-Request-ID" in response.headers


def test_swagger_docs_and_openapi_schema_load() -> None:
    docs_response = client.get("/docs")
    openapi_response = client.get("/openapi.json")

    assert docs_response.status_code == 200
    assert "Swagger UI" in docs_response.text

    assert openapi_response.status_code == 200
    schema = openapi_response.json()
    assert schema["info"]["title"] == "CloudVault API"
    assert "/api/v1/health" in schema["paths"]


def test_cors_allows_local_frontend_origin() -> None:
    response = client.options(
        "/api/v1/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_unknown_route_returns_structured_error_envelope() -> None:
    response = client.get("/api/v1/does-not-exist")

    assert response.status_code == 404
    body = response.json()
    assert "error" in body
    assert body["error"]["code"] == "HTTP_404"
    assert "request_id" in body["error"]


def test_settings_parse_comma_separated_cors_origins() -> None:
    settings = Settings(CORS_ORIGINS="http://localhost:5173, http://127.0.0.1:5173")

    assert settings.CORS_ORIGINS == [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
