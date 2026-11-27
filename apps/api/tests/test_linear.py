from datetime import UTC

from sqlalchemy import inspect, text
from sqlmodel import SQLModel, create_engine

from app.config import reset_settings_cache
from app.db import _ensure_block_linear_columns
from app.services.linear import LinearAPIError, nest_issues


def _node(issue_id, identifier, title, parent=None, children=None, team="team-1"):
    return {
        "id": issue_id,
        "identifier": identifier,
        "title": title,
        "url": f"https://linear.app/issue/{identifier}",
        "state": {"id": f"st-{issue_id}", "name": "Todo", "type": "unstarted"},
        "team": {"id": team},
        "parent": parent,
        "children": {"nodes": children or []},
    }


def test_nest_issues_groups_subissues_under_parent():
    child = {
        "id": "child",
        "identifier": "ENG-2",
        "title": "Write tests",
        "url": "https://linear.app/issue/ENG-2",
        "state": {"id": "s2", "name": "Todo", "type": "unstarted"},
        "team": {"id": "team-1"},
    }
    parent = _node("parent", "ENG-1", "Planner", children=[child])
    tree = nest_issues([parent])
    assert [issue["identifier"] for issue in tree] == ["ENG-1"]
    assert tree[0]["children"][0]["identifier"] == "ENG-2"
    assert "parent_id" not in tree[0]


def test_nest_issues_keeps_an_unassigned_parent_as_the_header():
    assigned = _node(
        "child",
        "ENG-2",
        "Write tests",
        parent={
            "id": "parent",
            "identifier": "ENG-1",
            "title": "Planner",
            "url": "https://linear.app/issue/ENG-1",
            "state": {"id": "s1", "name": "Started", "type": "started"},
            "team": {"id": "team-1"},
        },
    )
    tree = nest_issues([assigned])
    assert tree[0]["identifier"] == "ENG-1"
    assert tree[0]["children"][0]["identifier"] == "ENG-2"


def test_issues_when_key_missing(auth_client, monkeypatch):
    monkeypatch.delenv("LINEAR_API_KEY", raising=False)
    reset_settings_cache()
    response = auth_client.get("/api/linear/issues")
    assert response.status_code == 200
    body = response.json()
    assert body["configured"] is False
    assert body["issues"] == []
    assert "LINEAR_API_KEY" in body["detail"]


def test_open_issue_redirects_to_current_linear_url(auth_client, monkeypatch):
    url = "https://linear.app/workspace/issue/ENG-2/current-title"

    def fake_graphql(query, variables, settings):
        assert "issue(id: $id) { url }" in query
        assert variables == {"id": "issue-1"}
        return {"issue": {"url": url}}

    monkeypatch.setattr("app.services.linear.graphql", fake_graphql)
    response = auth_client.get("/api/linear/issues/issue-1/open", follow_redirects=False)
    assert response.status_code == 307
    assert response.headers["location"] == url
    assert response.headers["cache-control"] == "no-store"

    url = "https://linear.app.example.org/issue/ENG-2"
    response = auth_client.get("/api/linear/issues/issue-1/open", follow_redirects=False)
    assert response.status_code == 404
    assert "location" not in response.headers


def test_issues_lists_assigned_work(auth_client, monkeypatch):
    monkeypatch.setenv("LINEAR_API_KEY", "lin_api_test")
    reset_settings_cache()
    captured = {}

    def fake_post(url, headers, json, timeout):
        captured["url"] = url
        captured["auth"] = headers["Authorization"]
        captured["query"] = json["query"]

        class Response:
            status_code = 200

            def json(self):
                return {
                    "data": {
                        "viewer": {
                            "assignedIssues": {
                                "nodes": [
                                    _node(
                                        "parent",
                                        "ENG-1",
                                        "Planner",
                                        children=[
                                            {
                                                "id": "child",
                                                "identifier": "ENG-2",
                                                "title": "Proxy",
                                                "url": "https://linear.app/issue/ENG-2",
                                                "state": {
                                                    "id": "s2",
                                                    "name": "Todo",
                                                    "type": "unstarted",
                                                },
                                                "team": {"id": "team-1"},
                                            }
                                        ],
                                    )
                                ]
                            }
                        }
                    }
                }

        return Response()

    monkeypatch.setattr("app.services.linear.httpx.post", fake_post)
    response = auth_client.get("/api/linear/issues")
    assert response.status_code == 200
    body = response.json()
    assert body["configured"] is True
    assert body["issues"][0]["identifier"] == "ENG-1"
    assert body["issues"][0]["children"][0]["identifier"] == "ENG-2"
    assert captured["url"] == "https://api.linear.app/graphql"
    assert captured["auth"] == "lin_api_test"
    assert "lin_api_test" not in response.text
    reset_settings_cache()


def test_linear_error_does_not_leak_the_key(auth_client, monkeypatch):
    monkeypatch.setenv("LINEAR_API_KEY", "lin_api_secret")
    reset_settings_cache()

    def fake_post(url, headers, json, timeout):
        class Response:
            status_code = 200

            def json(self):
                return {"errors": [{"message": "bad token lin_api_secret"}]}

        return Response()

    monkeypatch.setattr("app.services.linear.httpx.post", fake_post)
    response = auth_client.get("/api/linear/issues")
    assert response.status_code == 200
    assert response.json()["configured"] is True
    assert "lin_api_secret" not in response.text
    assert "Linear query failed" in response.json()["detail"]
    reset_settings_cache()


def test_create_subissue_and_close(auth_client, monkeypatch):
    monkeypatch.setenv("LINEAR_API_KEY", "lin_api_test")
    reset_settings_cache()
    calls = []

    def fake_post(url, headers, json, timeout):
        calls.append(json)
        query = json["query"]

        class Response:
            status_code = 200

            def json(self):
                if "IssueCreate" in query:
                    return {
                        "data": {
                            "issueCreate": {
                                "success": True,
                                "issue": _node("new", "ENG-9", json["variables"]["input"]["title"]),
                            }
                        }
                    }
                if "IssueTeamStates" in query:
                    return {
                        "data": {
                            "issue": {
                                "id": "child",
                                "team": {
                                    "states": {
                                        "nodes": [
                                            {"id": "done", "name": "Done", "type": "completed"},
                                            {"id": "todo", "name": "Todo", "type": "unstarted"},
                                        ]
                                    }
                                },
                            }
                        }
                    }
                return {
                    "data": {
                        "issueUpdate": {
                            "success": True,
                            "issue": _node("child", "ENG-2", "Proxy"),
                        }
                    }
                }

        return Response()

    monkeypatch.setattr("app.services.linear.httpx.post", fake_post)
    created = auth_client.post(
        "/api/linear/issues",
        json={"title": "Follow up", "parent_id": "parent", "team_id": "team-1"},
    )
    assert created.status_code == 201
    assert created.json()["identifier"] == "ENG-9"
    assert calls[0]["variables"]["input"]["parentId"] == "parent"

    moved = auth_client.post(
        "/api/linear/issues/child/parent",
        json={"parent_id": "other"},
    )
    assert moved.status_code == 200
    assert calls[1]["variables"]["input"]["parentId"] == "other"

    closed = auth_client.post("/api/linear/issues/child/close")
    assert closed.status_code == 200
    assert calls[-1]["variables"]["input"]["stateId"] == "done"
    reset_settings_cache()


def test_write_without_key_is_a_clear_error(auth_client, monkeypatch):
    monkeypatch.delenv("LINEAR_API_KEY", raising=False)
    reset_settings_cache()
    response = auth_client.post(
        "/api/linear/issues",
        json={"title": "Nope", "parent_id": "p", "team_id": "t"},
    )
    assert response.status_code == 400
    assert "LINEAR_API_KEY" in response.json()["detail"]


def test_linear_routes_require_login(client):
    assert client.get("/api/linear/issues").status_code == 401


def test_create_block_stores_linear_link(auth_client):
    from datetime import datetime

    start = datetime(2026, 7, 1, 9, 0, tzinfo=UTC)
    end = datetime(2026, 7, 1, 10, 0, tzinfo=UTC)
    response = auth_client.post(
        "/api/blocks",
        json={
            "date": "2026-07-01",
            "start_utc": start.isoformat(),
            "end_utc": end.isoformat(),
            "title": "Proxy the key",
            "category": "deep",
            "linear_issue_id": "issue-1",
            "linear_identifier": "ENG-2",
        },
    )
    assert response.status_code == 201
    body = response.json()
    assert body["linear_issue_id"] == "issue-1"
    assert body["linear_identifier"] == "ENG-2"
    day = auth_client.get("/api/day/2026-07-01").json()
    assert day["blocks"][0]["linear_identifier"] == "ENG-2"


def test_existing_database_gains_linear_columns():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE block DROP COLUMN linear_issue_id"))
        conn.execute(text("ALTER TABLE block DROP COLUMN linear_identifier"))
    _ensure_block_linear_columns(engine)
    names = {col["name"] for col in inspect(engine).get_columns("block")}
    assert "linear_issue_id" in names
    assert "linear_identifier" in names


def test_graphql_network_error_is_safe():
    import httpx

    from app.config import Settings
    from app.services.linear import graphql

    def boom(*_args, **_kwargs):
        raise httpx.ConnectError("nope")

    settings = Settings(linear_api_key="lin_api_test", admin_password="x" * 16)
    import app.services.linear as linear_mod

    original = linear_mod.httpx.post
    linear_mod.httpx.post = boom
    try:
        try:
            graphql("query { viewer { id } }", settings=settings)
        except LinearAPIError as exc:
            assert "lin_api_test" not in str(exc)
            assert "unreachable" in str(exc)
        else:
            raise AssertionError("expected LinearAPIError")
    finally:
        linear_mod.httpx.post = original
