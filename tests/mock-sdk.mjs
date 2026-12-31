export let canvas;
export let automaticOpening;
let listener;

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
    return {
        on(handler) { listener = handler; },
        rpc: {
            canvas: {
                async open(request) {
                    automaticOpening = canvas.open(request);
                    return automaticOpening;
                },
            },
        },
        async log() {},
    };
}

export function emit(event) {
    listener(event);
}
