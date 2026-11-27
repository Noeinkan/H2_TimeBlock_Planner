"""Server-side Linear GraphQL client.

The personal API key is read from the environment and is never returned
to the browser.
"""

from __future__ import annotations

import httpx

from app.config import Settings, get_settings

LINEAR_URL = "https://api.linear.app/graphql"

_ISSUE_FIELDS = """
  id
  identifier
  title
  url
  state { id name type }
  team { id }
"""

ASSIGNED_QUERY = f"""
query AssignedIssues {{
  viewer {{
    assignedIssues(
      first: 50
      filter: {{ state: {{ type: {{ nin: ["completed", "canceled"] }} }} }}
    ) {{
      nodes {{
        {_ISSUE_FIELDS}
        parent {{
          {_ISSUE_FIELDS}
        }}
        children(
          first: 50
          filter: {{ state: {{ type: {{ nin: ["completed", "canceled"] }} }} }}
        ) {{
          nodes {{
            {_ISSUE_FIELDS}
          }}
        }}
      }}
    }}
  }}
}}
"""

CREATE_MUTATION = f"""
mutation IssueCreate($input: IssueCreateInput!) {{
  issueCreate(input: $input) {{
    success
    issue {{
      {_ISSUE_FIELDS}
    }}
  }}
}}
"""

UPDATE_MUTATION = f"""
mutation IssueUpdate($id: String!, $input: IssueUpdateInput!) {{
  issueUpdate(id: $id, input: $input) {{
    success
    issue {{
      {_ISSUE_FIELDS}
      parent {{ id identifier title }}
    }}
  }}
}}
"""

STATES_QUERY = """
query IssueTeamStates($id: String!) {
  issue(id: $id) {
    id
    team {
      states {
        nodes { id name type }
      }
    }
  }
}
"""

ISSUE_LINK_QUERY = """
query IssueLink($id: String!) {
  issue(id: $id) { url }
}
"""


class LinearNotConfigured(Exception):
    """LINEAR_API_KEY is empty. The planner should keep working."""


class LinearAPIError(Exception):
    """Linear rejected the call or could not be reached. Message is safe to show."""


def _authorization(key: str) -> str:
    cleaned = key.strip()
    if cleaned.lower().startswith("bearer "):
        return cleaned
    return cleaned


def graphql(query: str, variables: dict | None = None, settings: Settings | None = None) -> dict:
    settings = settings or get_settings()
    key = (settings.linear_api_key or "").strip()
    if not key:
        raise LinearNotConfigured("LINEAR_API_KEY is not set")
    try:
        response = httpx.post(
            LINEAR_URL,
            headers={
                "Authorization": _authorization(key),
                "Content-Type": "application/json",
            },
            json={"query": query, "variables": variables or {}},
            timeout=20.0,
        )
    except httpx.HTTPError as exc:
        raise LinearAPIError("Linear is unreachable") from exc
    if response.status_code in (401, 403):
        raise LinearAPIError("Linear rejected the API key")
    if response.status_code >= 400:
        raise LinearAPIError("Linear returned an error")
    try:
        payload = response.json()
    except ValueError as exc:
        raise LinearAPIError("Linear returned an unreadable response") from exc
    errors = payload.get("errors") or []
    if errors:
        message = str(errors[0].get("message") or "Linear query failed")
        if key in message or "lin_api_" in message:
            message = "Linear query failed"
        raise LinearAPIError(message)
    data = payload.get("data")
    return data if isinstance(data, dict) else {}


def _state(node: dict) -> dict:
    state = node.get("state") or {}
    return {
        "id": state.get("id") or "",
        "name": state.get("name") or "",
        "type": state.get("type") or "",
    }


def _brief(node: dict, parent_id: str = "") -> dict:
    parent = node.get("parent") or {}
    team = node.get("team") or {}
    return {
        "id": node.get("id") or "",
        "identifier": node.get("identifier") or "",
        "title": node.get("title") or "",
        "url": node.get("url") or "",
        "state": _state(node),
        "team_id": team.get("id") or "",
        "parent_id": parent.get("id") or parent_id,
        "children": [],
    }


def _merge(existing: dict, incoming: dict) -> dict:
    for field in ("identifier", "title", "url", "team_id", "parent_id"):
        if incoming.get(field) and not existing.get(field):
            existing[field] = incoming[field]
    if incoming["state"]["name"] and not existing["state"]["name"]:
        existing["state"] = incoming["state"]
    return existing


def nest_issues(raw_nodes: list[dict]) -> list[dict]:
    """Group assigned issues under their parent. Parents missing from the
    assignment list are still shown so a sub-issue is not left floating."""
    by_id: dict[str, dict] = {}

    def upsert(raw: dict, parent_id: str = "") -> dict:
        item = _brief(raw, parent_id)
        if not item["id"]:
            return item
        current = by_id.get(item["id"])
        if current is None:
            by_id[item["id"]] = item
            return item
        return _merge(current, item)

    for raw in raw_nodes:
        parent = raw.get("parent") or {}
        if parent.get("id"):
            upsert(parent)
        node = upsert(raw)
        for child in (raw.get("children") or {}).get("nodes") or []:
            if isinstance(child, dict):
                upsert(child, parent_id=node["id"])

    roots: list[dict] = []
    for item in by_id.values():
        parent_id = item.get("parent_id") or ""
        if parent_id and parent_id in by_id and parent_id != item["id"]:
            by_id[parent_id]["children"].append(item)
        else:
            roots.append(item)
    for item in by_id.values():
        item["children"].sort(key=lambda child: child.get("identifier") or "")
        item.pop("parent_id", None)
    roots.sort(key=lambda issue: issue.get("identifier") or "")
    return roots


UPDATED_QUERY = f"""
query UpdatedAssigned($since: DateTimeOrDuration!) {{
  viewer {{
    assignedIssues(
      first: 50
      filter: {{ updatedAt: {{ gt: $since }} }}
    ) {{
      nodes {{
        {_ISSUE_FIELDS}
        updatedAt
        parent {{ id identifier title url }}
      }}
    }}
  }}
}}
"""


def fetch_updated_assigned(since_iso: str, settings: Settings | None = None) -> list[dict]:
    """Assigned issues updated after ``since_iso``, including completed ones."""
    data = graphql(UPDATED_QUERY, {"since": since_iso}, settings=settings)
    nodes = (
        ((data.get("viewer") or {}).get("assignedIssues") or {}).get("nodes") or []
    )
    return [node for node in nodes if isinstance(node, dict)]


def comment_on_issue(issue_id: str, body: str, settings: Settings | None = None) -> None:
    data = graphql(
        """
        mutation Comment($input: CommentCreateInput!) {
          commentCreate(input: $input) { success }
        }
        """,
        {"input": {"issueId": issue_id, "body": body}},
        settings=settings,
    )
    payload = data.get("commentCreate") or {}
    if not payload.get("success"):
        raise LinearAPIError("Linear did not add the comment")


def update_issue_title(issue_id: str, title: str, settings: Settings | None = None) -> None:
    data = graphql(
        UPDATE_MUTATION,
        {"id": issue_id, "input": {"title": title}},
        settings=settings,
    )
    payload = data.get("issueUpdate") or {}
    if not payload.get("success"):
        raise LinearAPIError("Linear did not update the title")


def fetch_assigned_tree(settings: Settings | None = None) -> list[dict]:
    data = graphql(ASSIGNED_QUERY, settings=settings)
    nodes = (
        ((data.get("viewer") or {}).get("assignedIssues") or {}).get("nodes") or []
    )
    return nest_issues([node for node in nodes if isinstance(node, dict)])


def fetch_issue_url(issue_id: str, settings: Settings | None = None) -> str | None:
    data = graphql(ISSUE_LINK_QUERY, {"id": issue_id}, settings=settings)
    url = (data.get("issue") or {}).get("url")
    if isinstance(url, str) and url.startswith("https://linear.app/"):
        return url
    return None


def create_subissue(
    title: str, parent_id: str, team_id: str, settings: Settings | None = None
) -> dict:
    data = graphql(
        CREATE_MUTATION,
        {"input": {"title": title, "parentId": parent_id, "teamId": team_id}},
        settings=settings,
    )
    payload = data.get("issueCreate") or {}
    if not payload.get("success") or not payload.get("issue"):
        raise LinearAPIError("Linear did not create the sub-issue")
    return payload["issue"]


def move_subissue(issue_id: str, parent_id: str, settings: Settings | None = None) -> dict:
    data = graphql(
        UPDATE_MUTATION,
        {"id": issue_id, "input": {"parentId": parent_id}},
        settings=settings,
    )
    payload = data.get("issueUpdate") or {}
    if not payload.get("success") or not payload.get("issue"):
        raise LinearAPIError("Linear did not move the issue")
    return payload["issue"]


def _completed_state_id(states: list[dict], preferred_name: str = "Done") -> str | None:
    completed = [state for state in states if (state or {}).get("type") == "completed"]
    if not completed:
        return None
    wanted = (preferred_name or "Done").strip().lower()
    for state in completed:
        if (state.get("name") or "").strip().lower() == wanted:
            return state.get("id")
    for state in completed:
        if (state.get("name") or "").strip().lower() == "done":
            return state.get("id")
    return completed[0].get("id")


def close_issue(issue_id: str, settings: Settings | None = None) -> dict:
    data = graphql(STATES_QUERY, {"id": issue_id}, settings=settings)
    issue = data.get("issue") or {}
    states = ((issue.get("team") or {}).get("states") or {}).get("nodes") or []
    preferred = settings.linear_done_state if settings else "Done"
    state_id = _completed_state_id(states, preferred)
    if not state_id:
        raise LinearAPIError("This team has no completed state")
    updated = graphql(
        UPDATE_MUTATION,
        {"id": issue_id, "input": {"stateId": state_id}},
        settings=settings,
    )
    payload = updated.get("issueUpdate") or {}
    if not payload.get("success") or not payload.get("issue"):
        raise LinearAPIError("Linear did not close the issue")
    return payload["issue"]
