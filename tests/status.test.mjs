import { test } from "node:test";
import { strict as assert } from "node:assert";
import { createStatusTracker } from "../com.github.copilot/extensions/status-rabbit/status.mjs";

const event = (type, requestId, extra = {}) => ({ type, data: { requestId, ...extra } });

test("activity moves from unknown to working and then idle", () => {
    const tracker = createStatusTracker();
    assert.equal(tracker.current(), "unknown");
    tracker.receive(event("user.message"));
    assert.equal(tracker.current(), "working");
    tracker.receive(event("assistant.turn_end"));
    assert.equal(tracker.current(), "working");
    tracker.receive(event("session.idle"));
    assert.equal(tracker.current(), "idle");
});

test("attention wins until every request completes", () => {
    const tracker = createStatusTracker();
    tracker.receive(event("assistant.turn_start"));
    tracker.receive(event("permission.requested", "p"));
    tracker.receive(event("user_input.requested", "u"));
    tracker.receive(event("elicitation.requested", "q"));
    tracker.receive(event("exit_plan_mode.requested", "plan"));
    tracker.receive(event("session.idle"));
    tracker.receive(event("permission.completed", "p"));
    assert.equal(tracker.current(), "waiting");
    tracker.receive(event("user_input.completed", "u"));
    assert.equal(tracker.current(), "waiting");
    tracker.receive(event("elicitation.completed", "q"));
    assert.equal(tracker.current(), "waiting");
    tracker.receive(event("exit_plan_mode.completed", "plan"));
    assert.equal(tracker.current(), "working");
    tracker.receive(event("session.idle"));
    assert.equal(tracker.current(), "idle");
});

test("hook-resolved permissions do not claim user attention", () => {
    const tracker = createStatusTracker();
    tracker.receive(event("user.message"));
    tracker.receive(event("permission.requested", "p", { resolvedByHook: true }));
    assert.equal(tracker.current(), "working");
});

test("permission requests without a request id still require attention", () => {
    const tracker = createStatusTracker();
    tracker.receive({ type: "permission.requested", data: {} });
    assert.equal(tracker.current(), "waiting");
    tracker.receive({ type: "permission.completed", data: {} });
    assert.equal(tracker.current(), "working");
});

test("non-interactive tool events do not claim user attention", () => {
    const tracker = createStatusTracker();
    tracker.receive(event("session.idle"));
    tracker.receive(event("external_tool.requested", "f"));
    tracker.receive(event("external_tool.completed", "f"));
    assert.equal(tracker.current(), "idle");
});

test("pending permission snapshots take priority and failures show unknown", () => {
    const tracker = createStatusTracker();
    tracker.receive(event("assistant.turn_start"));
    tracker.setPermissionState("pending");
    assert.equal(tracker.current(), "waiting");
    tracker.setPermissionState("clear");
    assert.equal(tracker.current(), "working");
    tracker.setPermissionState("unavailable");
    assert.equal(tracker.current(), "unavailable");
    tracker.setPermissionState("clear");
    assert.equal(tracker.current(), "working");
});

test("unidentified completions do not clear identified requests", () => {
    const tracker = createStatusTracker();
    tracker.receive(event("permission.requested", "p"));
    tracker.receive(event("permission.completed"));
    assert.equal(tracker.current(), "waiting");
    tracker.receive(event("permission.completed", "p"));
    assert.equal(tracker.current(), "working");
});

test("permission snapshots override stale permission events", () => {
    const tracker = createStatusTracker();
    tracker.receive(event("assistant.turn_start"));
    tracker.receive(event("permission.requested", "old"));
    tracker.setPermissionState("clear");
    assert.equal(tracker.current(), "working");
    tracker.receive(event("permission.requested", "new"));
    assert.equal(tracker.current(), "working");
    tracker.setPermissionState("pending");
    assert.equal(tracker.current(), "waiting");
    tracker.setPermissionState("clear");
    assert.equal(tracker.current(), "working");
});

test("errors and disconnections are not shown as idle", () => {
    const tracker = createStatusTracker();
    tracker.receive(event("session.error"));
    assert.equal(tracker.current(), "error");
    tracker.receive(event("session.shutdown"));
    assert.equal(tracker.current(), "unknown");
});
