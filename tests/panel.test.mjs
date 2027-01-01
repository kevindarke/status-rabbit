import { registerHooks } from "node:module";
import { setImmediate } from "node:timers/promises";
import { test } from "node:test";
import { strict as assert } from "node:assert";

registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === "@github/copilot-sdk/extension") {
            return { url: new URL("./mock-sdk.mjs", import.meta.url).href, shortCircuit: true };
        }
        return nextResolve(specifier, context);
    },
});

const sdk = await import("./mock-sdk.mjs");
await import("../com.github.copilot/extensions/status-rabbit/extension.mjs");

test("panel opens once, streams status, and closes its server", async () => {
    await setImmediate();
    const first = await sdk.automaticOpening;
    try {
        assert.ok(first?.url.startsWith("http://127.0.0.1:"));
        assert.deepEqual(await sdk.canvas.open({ instanceId: "copilot-status-face" }), first);

        const page = await fetch(first.url);
        assert.equal(page.status, 200);
        assert.match(await page.text(), /Nerdy rabbit/);
        assert.match(await fetch(first.url).then(response => response.text()), /Continue with auto-approval/);
        const continueResponse = await fetch(new URL("continue", first.url), { method: "POST" });
        assert.equal(continueResponse.status, 200);
        assert.deepEqual(sdk.permissionModes.at(-1), "manual");
        assert.deepEqual(sdk.sentPrompts.at(-1), "continue");
        const autoResponse = await fetch(new URL("continue-auto", first.url), { method: "POST" });
        assert.equal(autoResponse.status, 200);
        assert.deepEqual(sdk.permissionModes.at(-1), "allow-all");
        assert.deepEqual(sdk.sentPrompts.at(-1), "continue");
        const events = await fetch(new URL("events", first.url));
        const reader = events.body.getReader();
        const decoder = new TextDecoder();
        assert.match(decoder.decode((await reader.read()).value), /"status":"unknown"/);
        sdk.emit({ type: "assistant.turn_start", data: {} });
        assert.match(decoder.decode((await reader.read()).value), /"status":"working"/);
        sdk.setPendingPermissions([{ requestId: "approval" }]);
        assert.match(decoder.decode((await reader.read()).value), /"status":"waiting"/);
        sdk.setPendingPermissions([]);
        assert.match(decoder.decode((await reader.read()).value), /"status":"working"/);
        sdk.setPermissionError(new Error("test failure"));
        assert.match(decoder.decode((await reader.read()).value), /"status":"unavailable"/);
        sdk.setPermissionError(undefined);
        assert.match(decoder.decode((await reader.read()).value), /"status":"working"/);
        sdk.emit({ type: "elicitation.requested", data: { requestId: "test", message: "private" } });
        const message = decoder.decode((await reader.read()).value);
        assert.match(message, /"status":"waiting"/);
        assert.doesNotMatch(message, /private/);
        await reader.cancel();
    } finally {
        sdk.emit({ type: "session.shutdown", data: {} });
        sdk.canvas.onClose({ instanceId: "copilot-status-face" });
    }
});
