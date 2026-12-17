import type { Message } from "./types.ts";

export type Think = boolean | string;

export function promptOptions(values: Think[]): (Think | undefined)[] {
    if (!values.length || (values.length === 1 && values[0] === false)) return [undefined];
    return values.filter(value => value !== false || !values.includes("off"));
}

export function promptLabel(value: Think | undefined) {
    if (value === undefined) return "Run Prompt";
    if (value === false || value === "off") return "Run Prompt · No thinking";
    if (value === true) return "Run Prompt · Thinking";
    const level = value === "xhigh" ? "Extra-high" : value[0].toUpperCase() + value.slice(1);
    return `Run Prompt · ${level} thinking`;
}

export function promptMessages(messages: Message[]) {
    // Send opted-in traces as context even on models that discard past thinking fields.
    return messages.filter(m => m.includeInQuery).map(({ role, content }) =>
        role === "thinking"
            ? { role: "assistant", content: `[Thinking]\n${content}` }
            : { role, content }
    );
}

export async function* readReply(body: ReadableStream<Uint8Array>) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    while (true) {
        const { value, done } = await reader.read();
        pending += decoder.decode(value, { stream: !done });
        const lines = pending.split("\n");
        pending = done ? "" : lines.pop()!;
        for (const line of lines) {
            if (!line.trim()) continue;
            const data = JSON.parse(line);
            if (data.error) throw new Error(data.error);
            if (data.message?.thinking || data.message?.content) yield data.message;
        }
        if (done) break;
    }
}

export function appendReply(
    previous: Message[],
    start: number,
    thinking?: string,
    content?: string,
): Message[] {
    const messages = [...previous];
    if (thinking) {
        if (messages[start]?.role !== "thinking") {
            messages.splice(start, 0, {
                role: "thinking", content: "", includeInQuery: false,
            });
        }
        const trace = messages[start];
        messages[start] = { ...trace, content: trace.content + thinking };
    }
    if (content) {
        const index = messages[start]?.role === "thinking" ? start + 1 : start;
        const answer = messages[index] ?? {
            role: "assistant", content: "", includeInQuery: true,
        };
        messages[index] = { ...answer, content: answer.content + content };
    }
    return messages;
}
