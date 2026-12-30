from database.db import db


def test_signup_login_and_me(client):
    res = client.post("/auth/signup", json={"name": "Ravi", "email": "Ravi@Example.com", "password": "secret123"})
    assert res.status_code == 200
    body = res.json()
    assert body["user"] == {**body["user"], "email": "ravi@example.com", "role": "citizen"}

    me = client.get("/auth/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert me.status_code == 200 and me.json()["name"] == "Ravi"

    login = client.post("/auth/login", json={"email": "ravi@example.com", "password": "secret123", "role": "citizen"})
    assert login.status_code == 200


def test_duplicate_signup_and_short_password(client):
    payload = {"name": "A", "email": "a@example.com", "password": "secret123"}
    assert client.post("/auth/signup", json=payload).status_code == 200
    assert client.post("/auth/signup", json=payload).status_code == 409
    assert client.post("/auth/signup", json={**payload, "email": "b@example.com", "password": "123"}).status_code == 422


def test_citizen_cannot_log_in_as_police(client, citizen):
    client.post("/auth/signup", json={"name": "C", "email": "c@example.com", "password": "secret123"})
    res = client.post("/auth/login", json={"email": "c@example.com", "password": "secret123", "role": "police"})
    assert res.status_code == 401


def test_login_lockout_is_stored_in_database(client):
    client.post("/auth/signup", json={"name": "D", "email": "d@example.com", "password": "secret123"})
    bad = {"email": "d@example.com", "password": "wrong-pass", "role": "citizen"}
    for _ in range(5):
        assert client.post("/auth/login", json=bad).status_code == 401
    assert db["rate_limits"].count_documents({"key": "login:d@example.com"}) == 1
    # Even the right password is refused while locked out.
    good = {**bad, "password": "secret123"}
    assert client.post("/auth/login", json=good).status_code == 429


def test_tampered_token_rejected(client, citizen):
    token = citizen["Authorization"].split()[1]
    forged = token[:-2] + ("aa" if not token.endswith("aa") else "bb")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
