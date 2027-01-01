import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createCanvas, CanvasError, joinSession } from "@github/copilot-sdk/extension";
import { createStatusTracker } from "./status.mjs";

const canvasId = "copilot-status-face";
const instances = new Map();
const tracker = createStatusTracker(status => {
    const message = `data: ${JSON.stringify({ status })}\n\n`;
    for (const { clients } of instances.values()) {
        for (const client of clients) client.write(message);
    }
});

async function open({ instanceId, session: canvasSession }) {
    const existing = instances.get(instanceId);
    if (existing) {
        if (canvasSession) existing.session = canvasSession;
        return { title: "Status Rabbit", url: existing.url };
    }

    let page;
    try {
        page = await readFile(new URL("./page.html", import.meta.url));
    } catch (error) {
        throw new CanvasError("page_unavailable", `Cannot load the status panel: ${error.message}`);
    }

    const clients = new Set();
    const server = createServer((request, response) => {
        if (request.method === "POST" && (request.url === "/continue" || request.url === "/continue-auto")) {
            let body = "";
            request.setEncoding("utf8");
            request.on("data", chunk => { body += chunk; });
            request.on("end", async () => {
                try {
                    const instance = instances.get(instanceId);
                    const liveSession = instance?.session ?? canvasSession;
                    if (!liveSession) throw new Error("The chat session is unavailable.");

                    const mode = request.url === "/continue-auto" ? "allow-all" : "manual";
                    const modeResult = await liveSession.rpc.permissions.setMode({ mode });
                    await liveSession.send({ prompt: "continue" });

                    response.writeHead(200, {
                        "Content-Type": "application/json; charset=utf-8",
                        "Cache-Control": "no-store",
                    });
                    response.end(JSON.stringify({
                        sent: true,
                        mode: modeResult?.mode ?? mode,
                    }));
                } catch (error) {
                    response.writeHead(503, {
                        "Content-Type": "application/json; charset=utf-8",
                        "Cache-Control": "no-store",
                    });
                    response.end(JSON.stringify({
                        sent: false,
                        error: error instanceof Error ? error.message : "Could not continue the chat.",
                    }));
                }
            });
            return;
        }
        if (request.method !== "GET") {
            response.writeHead(405).end();
            return;
        }
        if (request.url === "/") {
            response.writeHead(200, {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
            });
            response.end(page);
        } else if (request.url === "/events") {
            response.writeHead(200, {
                "Content-Type": "text/event-stream",
                "Cache-Control": "no-store",
                "Connection": "keep-alive",
            });
            clients.add(response);
            response.write(`data: ${JSON.stringify({ status: tracker.current() })}\n\n`);
            response.on("close", () => clients.delete(response));
        } else {
            response.writeHead(404).end();
        }
    });
    try {
        await new Promise((resolve, reject) => {
            server.once("error", reject);
            server.listen(0, "127.0.0.1", resolve);
        });
    } catch (error) {
        throw new CanvasError("server_unavailable", `Cannot start the status panel: ${error.message}`);
    }
    const url = `http://127.0.0.1:${server.address().port}/`;
    instances.set(instanceId, { server, clients, url, session: canvasSession });
    return { title: "Status Rabbit", url };
}

function onClose({ instanceId }) {
    const instance = instances.get(instanceId);
    if (!instance) return;
    instances.delete(instanceId);
    for (const client of instance.clients) client.end();
    instance.server.close();
}

const session = await joinSession({
    canvases: {
        definitions: [createCanvas({
            id: canvasId,
            displayName: "Status Rabbit",
            description: "Shows a visual cue for this Copilot session's activity and input requests.",
            open,
            onClose,
            actions: [
                {
                    name: "continue",
                    description: "Continue the active chat with the normal approval flow.",
                    inputSchema: { type: "object", properties: {} },
                },
                {
                    name: "continue_auto_approval",
                    description: "Continue the active chat and allow routine tool approvals.",
                    inputSchema: { type: "object", properties: {} },
                },
            ],
        })],
    },
});
let stopped = false;
let permissionTimer;
let permissionWatchdog;
let permissionReadFailed = false;

function reportPermissionFailure(error) {
    if (stopped) return;
    tracker.setPermissionState("unavailable");
    if (!permissionReadFailed) {
        console.error("Status Rabbit cannot monitor pending permissions:", error);
        permissionReadFailed = true;
    }
}

async function refreshPermissions() {
    permissionWatchdog = setTimeout(() => {
        reportPermissionFailure(new Error("Pending permission request timed out"));
    }, 2000);
    permissionWatchdog.unref();
    try {
        const result = await session.rpc.permissions.pendingRequests();
        if (stopped) return;
        if (!Array.isArray(result.items)) throw new Error("Invalid pending permission response");
        tracker.setPermissionState(result.items.length ? "pending" : "clear");
        permissionReadFailed = false;
    } catch (error) {
        if (stopped) return;
        reportPermissionFailure(error);
    } finally {
        clearTimeout(permissionWatchdog);
    }
    permissionTimer = setTimeout(refreshPermissions, 500);
    permissionTimer.unref();
}

session.on(event => {
    if (event.type === "session.shutdown") {
        stopped = true;
        clearTimeout(permissionTimer);
        clearTimeout(permissionWatchdog);
    }
    tracker.receive(event);
});
tracker.setPermissionState("unavailable");
void refreshPermissions();

// Defer until the provider has registered; hosts may not support automatic opening.
setImmediate(() => {
    session.rpc.canvas.open({ canvasId, instanceId: "copilot-status-face" }).catch(error => {
        session.log(`Status panel could not open automatically: ${error.message}`);
    });
});
