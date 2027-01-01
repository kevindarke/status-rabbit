# Status Rabbit

A Copilot canvas plugin showing a nerdy rabbit: green while working, blue when
idle, and red with a raised hand for direct user input, approvals, MCP
elicitation, plan-mode exit requests or a session error.
The label also spells out the state; VS Code sound cues are unchanged.

![Status Rabbit showing its working state](assets/preview.png)

This is experimental. It reflects the events delivered to its own session,
not every VS Code chat or application. It starts as **Status unknown** and
returns there if the panel loses its connection. Host support, automatic
opening and delivery of all approval events must be verified before relying
on it; keep the chat's actual prompts visible. It does not approve anything.

The extension starts eagerly so it can observe session events and checks the
session's pending permission requests twice a second. If that check fails, it
shows **Status unknown** rather than claiming that no approval is needed. It
asks the host to open its canvas automatically. Hosts may reject automatic opening.
It serves only local HTML and status on an ephemeral loopback port; it does
not send conversation content or credentials to the panel, store state, or
make external network requests.

The panel also provides two chat actions:

- **Continue** submits `continue` in the active chat with the normal approval flow.
- **Continue with auto-approval** submits `continue` after setting the session to
  allow-all routine tool approvals. It remains session permission state until
  changed again; destructive or policy-blocked actions may still require
  confirmation under the host's managed policy.

To install, use VS Code's **Chat: Install Plugin from Source**, choose User,
and select this folder. Enable it for the Copilot harness and start a fresh
session. If it does not open automatically, ask Copilot to open the
`copilot-status-face` canvas. Disable or uninstall it in Agent Customizations.
For local development, VS Code's `chat.pluginLocations` setting can instead
register this repository folder directly.

The plugin has no third-party dependencies. Tests use Node's built-in runner:
`node --test tests/*.test.mjs`.
