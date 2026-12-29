from fastapi.testclient import TestClient
from sklearn.datasets import load_digits

from api.index import app

client = TestClient(app)


def test_health():
    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["accuracy"] > 0.95


def test_predict():
    digits = load_digits()
    hits = sum(
        client.post("/api/predict", json={"pixels": (x / 16).tolist()}).json()["digit"] == y
        for x, y in zip(digits.data[:100], digits.target[:100])
    )
    assert hits >= 95


def test_rejects_wrong_size():
    assert client.post("/api/predict", json={"pixels": [0, 1]}).status_code == 422


def test_home():
    assert "Desenhe" in client.get("/").text
