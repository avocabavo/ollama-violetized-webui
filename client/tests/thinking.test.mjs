import test from "node:test";
import assert from "node:assert/strict";
import { appendReply, promptMessages, promptOptions, readReply } from "../src/thinking.ts";

test("offers model levels without duplicate off buttons", () => {
    assert.deepEqual(promptOptions([false, "off", "low", "high", "xhigh"]), ["off", "low", "high", "xhigh"]);
    assert.deepEqual(promptOptions([false, true]), [false, true]);
    assert.deepEqual(promptOptions([false]), [undefined]);
    assert.deepEqual(promptOptions([]), [undefined]);
});

test("split UTF-8, mixed output and an unterminated last line preserve separate cards", async () => {
    const bytes = new TextEncoder().encode(
        '{"message":{"thinking":"🧠"}}\n{"message":{"thinking":"!","content":"Yes"}}\n{"message":{"content":"."}}'
    );
    const stream = new ReadableStream({
        start(controller) {
            for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
            controller.close();
        },
    });
    let messages = [];
    for await (const { thinking, content } of readReply(stream)) {
        messages = appendReply(messages, 0, thinking, content);
    }
    assert.deepEqual(messages, [
        { role: "thinking", content: "🧠!", includeInQuery: false },
        { role: "assistant", content: "Yes.", includeInQuery: true },
    ]);
    assert.deepEqual(promptMessages(messages), [{ role: "assistant", content: "Yes." }]);
    messages[0].includeInQuery = true;
    messages[1].includeInQuery = false;
    assert.deepEqual(promptMessages(messages), [{ role: "assistant", content: "[Thinking]\n🧠!" }]);
});

test("ordinary replies have no empty thinking card", () => {
    assert.deepEqual(appendReply([], 0, "", "hello"), [
        { role: "assistant", content: "hello", includeInQuery: true },
    ]);
});
