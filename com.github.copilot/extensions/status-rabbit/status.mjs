export function createStatusTracker(notify = () => {}) {
    let activity = "unknown";
    const pending = new Set();

    function current() {
        return pending.size ? "waiting" : activity;
    }

    function receive(event) {
        const previous = current();
        const data = event.data ?? {};
        const type = event.type;
        const requestId = data.requestId;
        const category = type?.split(".")[0];

        if ([
            "permission.requested",
            "user_input.requested",
            "elicitation.requested",
            "exit_plan_mode.requested",
        ].includes(type)) {
            if (requestId && !(type === "permission.requested" && data.resolvedByHook)) {
                pending.add(`${category}:${requestId}`);
            }
        } else if ([
            "permission.completed",
            "user_input.completed",
            "elicitation.completed",
            "exit_plan_mode.completed",
        ].includes(type)) {
            if (requestId) pending.delete(`${category}:${requestId}`);
            activity = "working";
        } else if (type === "user.message" || type === "assistant.turn_start") {
            activity = "working";
        } else if (type === "session.idle") {
            activity = "idle";
        } else if (type === "session.error") {
            activity = "error";
        } else if (type === "session.shutdown") {
            activity = "unknown";
            pending.clear();
        }

        if (current() !== previous) notify(current());
    }

    return { current, receive };
}
