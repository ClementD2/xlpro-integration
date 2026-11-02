"""Human approvals and questions for the local development agent.

Each request has a single-use random identity and a ten-minute deadline. No decision
is inferred from silence, a stale browser response, a timeout or closing the agent.
Pending requests and command previews live only in memory.
"""

import asyncio
import json
import secrets
import threading
import time


class AgentControl:
    """Coordinate SDK callbacks with explicit decisions from the authenticated dashboard."""

    def __init__(self):
        self.condition = threading.Condition()
        self.pending = {}
        self.closed = False
        self.safe_tools = {"read_powershell", "list_powershell", "read_bash", "list_bash",
                           "ask_user", "task_complete"}

    def snapshot(self):
        """Return displayable pending requests, excluding internal wait/decision state."""
        with self.condition:
            return [{key: value for key, value in item.items() if key not in ("result", "deadline")}
                    for item in self.pending.values()]

    def request(self, kind, title, details, choices=None, allow_freeform=False, timeout=600):
        """Wait for one explicit approval/answer; raise on timeout, cancellation or invalid input."""
        if (kind not in ("command", "debugger", "permission", "question")
                or not isinstance(title, str) or not 1 <= len(title) <= 1000
                or not isinstance(details, str) or len(details) > 24000):
            raise ValueError("Action trop volumineuse pour être examinée intégralement.")
        choices = choices or []
        if (not isinstance(choices, list) or len(choices) > 20
                or any(not isinstance(choice, str) or not 1 <= len(choice) <= 500 for choice in choices)):
            raise ValueError("Choix de réponse invalides.")
        with self.condition:
            if self.closed or len(self.pending) >= 8:
                raise ValueError("L'agent est fermé ou trop de décisions sont en attente.")
            identifier = secrets.token_hex(16)
            item = dict(id=identifier, kind=kind, title=title, details=details,
                        choices=choices, allowFreeform=bool(allow_freeform),
                        createdAt=time.time(), result=None, deadline=time.monotonic() + timeout)
            self.pending[identifier] = item
            deadline = item["deadline"]
            try:
                while item["result"] is None and not self.closed:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise ValueError("Décision expirée après dix minutes ; aucune autorisation accordée.")
                    self.condition.wait(remaining)
                if self.closed:
                    raise ValueError("Demande de l'agent interrompue ; aucune autorisation accordée.")
                return item["result"]
            finally:
                self.pending.pop(identifier, None)

    def respond(self, identifier, approved=None, answer=None):
        """Resolve exactly one live request; refuse stale ids, duplicate answers and invalid choices."""
        with self.condition:
            item = self.pending.get(identifier) if isinstance(identifier, str) else None
            if (self.closed or item is None or item["result"] is not None
                    or time.monotonic() >= item["deadline"]):
                raise ValueError("Cette demande a expiré ou a déjà reçu une réponse.")
            if item["kind"] == "question":
                if (not isinstance(answer, str) or not 1 <= len(answer.strip()) <= 6000
                        or (item["choices"] and not item["allowFreeform"] and answer not in item["choices"])):
                    raise ValueError("Choisis une réponse proposée ou complète le champ autorisé.")
                item["result"] = dict(answer=answer, wasFreeform=answer not in item["choices"])
            else:
                if type(approved) is not bool:
                    raise ValueError("Une autorisation ou un refus explicite est requis.")
                item["result"] = approved
            self.condition.notify_all()

    def cancel(self):
        """Release all waiters without granting permission."""
        with self.condition:
            self.closed = True
            self.condition.notify_all()

    async def before_tool(self, payload, context):
        """Ask before every native command, including commands the CLI might consider read-only."""
        name = payload.get("toolName", "")
        if name in ("powershell", "bash", "stop_powershell", "stop_bash"):
            try:
                arguments = payload.get("toolArgs", {})
                details = json.dumps(arguments, ensure_ascii=False, indent=2)
                title = arguments.get("description", "Exécuter une commande locale") if isinstance(arguments, dict) else "Exécuter une commande locale"
                allowed = await asyncio.to_thread(self.request, "command", str(title), details)
                return dict(permissionDecision="allow" if allowed else "deny",
                            permissionDecisionReason="Décision explicite de l'utilisateur pour cette commande uniquement.")
            except (ValueError, asyncio.CancelledError) as error:
                return dict(permissionDecision="deny", permissionDecisionReason=str(error))
        if name in self.safe_tools:
            return None
        return dict(permissionDecision="deny", permissionDecisionReason="Outil non autorisé dans cet atelier.")

    async def permission(self, request, invocation):
        """Never grant an additional native permission silently, even after a tool approval."""
        from copilot.session import PermissionDecisionApproveOnce, PermissionDecisionReject
        try:
            details = json.dumps(request.to_dict(), ensure_ascii=False, indent=2)
            allowed = await asyncio.to_thread(self.request, "permission",
                                             "Autorisation supplémentaire demandée par Copilot", details)
            return PermissionDecisionApproveOnce(approved_interactively=True) if allowed else PermissionDecisionReject(
                feedback="L'utilisateur a refusé cette autorisation.")
        except (ValueError, asyncio.CancelledError) as error:
            return PermissionDecisionReject(feedback=str(error))

    async def question(self, request, invocation):
        """Relay the agent's exact question and choices instead of answering on the user's behalf."""
        return await asyncio.to_thread(
            self.request, "question", request.get("question", ""), "",
            request.get("choices", []), request.get("allowFreeform", False))
