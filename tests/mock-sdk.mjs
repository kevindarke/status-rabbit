export let canvas;
export let automaticOpening;
export let pendingPermissions = [];
export let permissionError;
export let sentPrompts = [];
export let permissionModes = [];
let listener;
const joinedSession = {
    on(handler) { listener = handler; },
    rpc: {
        permissions: {
            async pendingRequests() {
                if (permissionError) throw permissionError;
                return { items: pendingPermissions };
            },
            async setMode({ mode }) {
                permissionModes.push(mode);
                return { mode };
            },
        },
        canvas: {
            async open(request) {
                automaticOpening = canvas.open({ ...request, session: joinedSession });
                return automaticOpening;
            },
        },
    },
    async send({ prompt }) {
        sentPrompts.push(prompt);
        return "mock-message-id";
    },
    async log() {},
};

export class CanvasError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}

export const createCanvas = definition => {
    canvas = definition;
    return definition;
};

export async function joinSession() {
    return joinedSession;
}

export function emit(event) {
    listener(event);
}

export function setPendingPermissions(items) {
    pendingPermissions = items;
}

export function setPermissionError(error) {
    permissionError = error;
}
