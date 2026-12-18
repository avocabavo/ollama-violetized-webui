import { useEffect, useState, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import MessageCard from "./components/MessageCard";
import { collapsed, type Conversation, type Message, type OllamaModel } from "./types";
import { appendReply, promptOptions, promptLabel, promptMessages, readReply, type Think } from "./thinking";
import "./ConversationPage.css"

const DEBOUNCE_UPDATE_MS = 500; // Half second debounce

export default function ConversationPage({ onLogout }: { onLogout: () => void }) {
    const { file } = useParams<{ file: string }>();
    const [conversation, setConversation] = useState<Conversation | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [running, setRunning] = useState(false);
    const [models, setModels] = useState<OllamaModel[]>([]);

    useEffect(() => {
        fetch("/api/models")
            .then((res) => res.json())
            .then((d) => setModels(d.models ?? []))
            .catch((err) => setError(err.message));
    }, []);

    const model = conversation?.model;
    const [controls, setControls] = useState<{ model: string; values: Think[]; failed?: boolean }>();
    const [runError, setRunError] = useState("");
    useEffect(() => {
        if (!model) return;
        const controller = new AbortController();
        fetch("/api/models/thinking", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ model }),
            signal: controller.signal,
        }).then(async res => {
            if (!res.ok) throw new Error();
            const { values } = await res.json();
            setControls({ model, values });
        }).catch(() => {
            if (!controller.signal.aborted) setControls({ model, values: [], failed: true });
        });
        return () => controller.abort();
    }, [model]);

    const addMessage = async () => {
        const res = await fetch(
            "/api/conversations/" + file + "/messages",
            { method: "POST" },
        );

        if (!res.ok) return;

        const newMessage = await res.json();

        setConversation((prev) =>
            prev
                ? { ...prev, messages: [...prev.messages, newMessage] }
                : prev
        );
    };

    const updateMessage = (
        index: number,
        patch: Partial<Message>
    ) => {
        setConversation((prev) => {
            if (!prev) return prev;

            const messages = [...prev.messages];
            messages[index] = { ...messages[index], ...patch };

            return { ...prev, messages };
        });
    };

    const deleteMessage = (index: number) => {
        setConversation((prev) => {
            if (!prev) return prev;
            const messages = prev.messages.filter((_, i) => i !== index);
            return { ...prev, messages };
        });
    };

    const moveMessage = (index: number, direction: "up" | "down") => {
        setConversation((prev) => {
            if (!prev) return prev;

            const messages = [...prev.messages];
            const newIndex = direction === "up" ? index - 1 : index + 1;

            if (newIndex < 0 || newIndex >= messages.length) {
                return prev;
            }

            [messages[index], messages[newIndex]] = [
                messages[newIndex],
                messages[index],
            ];

            return { ...prev, messages };
        });
    };

    useEffect(() => {
        fetch("/api/conversations/" + file)
            .then((res) => {
                if (!res.ok) throw new Error("Failed to load conversation");
                return res.json();
            })
            .then((data: Conversation) => setConversation({
                ...data,
                messages: data.messages.map(message => ({
                    ...message,
                    [collapsed]: message.role === "thinking",
                })),
            }))
            .catch((err) => setError(err.message));
    }, [file]);

    const saveTimeout = useRef<number | null>(null);

    useEffect(() => {
        if (!conversation) return;

        if (saveTimeout.current) {
            clearTimeout(saveTimeout.current);
        }

        saveTimeout.current = window.setTimeout(async () => {
            await fetch(
                "/api/conversations/" + file,
                {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(conversation),
                }
            );
        }, DEBOUNCE_UPDATE_MS);
    }, [conversation]);

    const bottomRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        bottomRef?.current?.scrollIntoView({ behavior: "smooth" });
    }, [conversation?.messages.length]);

    const runPrompt = async (think?: Think) => {
        if (!conversation || running) return;
        const start = conversation.messages.length;
        setRunning(true);
        setRunError("");
        try {
            const res = await fetch("/api/run/" + file, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    model: conversation.model,
                    messages: promptMessages(conversation.messages),
                    think,
                }),
            });
            if (!res.ok || !res.body) {
                const data = await res.json().catch(() => null);
                throw new Error(data?.error || "Failed to run prompt");
            }

            for await (const { thinking, content } of readReply(res.body)) {
                setConversation(prev => {
                    if (!prev) return prev;
                    const messages = appendReply(prev.messages, start, thinking, content);
                    return { ...prev, messages };
                });
            }
            setConversation(prev => prev && ({
                ...prev,
                messages: [...prev.messages, { role: "user", content: "", includeInQuery: true }],
            }));
        } catch (err) {
            setRunError(err instanceof Error ? err.message : "Failed to run prompt");
        } finally {
            setRunning(false);
        }
    };

    const requestTokenCount = async (
        index: number,
        content: string
    ) => {
        if (!conversation) return;

        const res = await fetch("/api/tokens", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                model: conversation.model,
                text: content,
            }),
        });

        const { tokens } = await res.json();

        setConversation((prev) => {
            if (!prev || prev.messages[index]?.content !== content || prev.messages[index].tokens === tokens) return prev;

            const messages = [...prev.messages];
            messages[index] = { ...messages[index], tokens };
            return { ...prev, messages };
        });
    };

    const totalTokens = conversation?.messages
        .filter((m) => m.includeInQuery)
        .reduce((sum, m) => sum + (m.tokens ?? 0), 0)
        ?? 0;

    if (error) {
        return <div className="container error">{error}</div>;
    }

    if (!conversation) {
        return <div className="container">Loading...</div>;
    }

    return (
        <div className="container">
            <div className="nav">
                <a href="#" onClick={e => { e.preventDefault(); onLogout(); }}>
                    Logout
                </a>
                <Link to="/">Home</Link>
            </div>

            <header className="conversation-header">
                <h1>{conversation.name}</h1>
                <div className="model">Model: {conversation.model}</div>
            </header>

            <label className="model-select">
                Model
                <select
                    disabled={running}
                    value={conversation.model}
                    onChange={(e) =>
                        setConversation((prev) =>
                            prev ? { ...prev, model: e.target.value } : prev
                        )
                    }
                >
                    {models.map((model) => (
                        <option key={model.name} value={model.name}>
                            {model.name}
                        </option>
                    ))}
                </select>
            </label>

            <div className="messages">
                {conversation?.messages.map((msg, idx) => (
                    <MessageCard
                        key={idx}
                        running={running}
                        message={msg}
                        index={idx}
                        updateMessage={updateMessage}
                        requestTokenCount={requestTokenCount}
                        deleteMessage={deleteMessage}
                        moveMessage={moveMessage}
                        lastIndex={conversation.messages.length - 1}
                    />
                ))}
            </div>

            <div className="action-row">
                <button disabled={running} className="add-message" onClick={addMessage}>
                    + Add Message
                </button>

                <span className="total-tokens">
                    {totalTokens} tokens
                </span>

                {controls?.model === conversation.model ? promptOptions(controls.values).map(think => (
                    <button
                        key={JSON.stringify(think) ?? "default"}
                        className="run-prompt"
                        disabled={running}
                        onClick={() => runPrompt(think)}
                    >
                        ▶ {promptLabel(think)}
                    </button>
                )) : <span>Checking thinking options…</span>}
            </div>
            {controls?.model === conversation.model && controls.failed &&
                <p role="status">Couldn’t check thinking options. Using model defaults.</p>}
            {runError && <p role="alert">{runError}</p>}

            <div ref={bottomRef} />
        </div>
    );
}
