export function createStatusTracker(notify = () => {}) {
    let activity = "unknown";
    let permissionState = "unmonitored";
    const pending = new Set();

    function current() {
        if (pending.size || permissionState === "pending") return "waiting";
        if (activity === "error") return "error";
        return permissionState === "unavailable" ? "unavailable" : activity;
    }

    function setPermissionState(state) {
        const previous = current();
        permissionState = state;
        if (state !== "unmonitored") {
            for (const key of pending) {
                if (key.startsWith("permission:")) pending.delete(key);
            }
        }
        if (current() !== previous) notify(current());
    }

    function receive(event) {
        const previous = current();
        const data = event.data ?? {};
        const type = event.type;
        const requestId = data.requestId;
        const category = type?.split(".")[0];

        if (category === "permission" && permissionState !== "unmonitored") return;

        if ([
            "permission.requested",
            "user_input.requested",
            "elicitation.requested",
            "exit_plan_mode.requested",
        ].includes(type)) {
            if (!(type === "permission.requested" && data.resolvedByHook)) {
                pending.add(`${category}:${requestId || "default"}`);
            }
        } else if ([
            "permission.completed",
            "user_input.completed",
            "elicitation.completed",
            "exit_plan_mode.completed",
        ].includes(type)) {
            if (pending.delete(`${category}:${requestId || "default"}`)) {
                activity = "working";
            }
        } else if (type === "user.message" || type === "assistant.turn_start") {
            activity = "working";
        } else if (type === "session.idle") {
            activity = "idle";
        } else if (type === "session.error") {
            activity = "error";
        } else if (type === "session.shutdown") {
            activity = "unknown";
            permissionState = "unmonitored";
            pending.clear();
        }

        if (current() !== previous) notify(current());
    }

    return { current, receive, setPermissionState };
}
