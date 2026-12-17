import { useEffect, useRef } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Message } from "../types.ts";

const DEBOUNCE_RECOUNT_MS = 2000;

type Props = {
    running: boolean;
    message: Message;
    index: number;
    updateMessage: (
        index: number,
        patch: Partial<Message>
    ) => void;
    requestTokenCount: (index: number, content: string) => void;
    deleteMessage: (index: number) => void;
    moveMessage: (index: number, direction: "up" | "down") => void;
    lastIndex: number;
};

export default function MessageCard({
    running,
    message,
    index,
    updateMessage,
    requestTokenCount,
    deleteMessage,
    moveMessage,
    lastIndex
}: Props) {
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);

    useEffect(()=> {
        const el = textareaRef.current;
        if (!el) return;

        el.style.height = "auto";
        el.style.height = `${el.scrollHeight}px`;
    }, [message.content, message.previewMarkdown]);

    useEffect(() => {
        const timeout = setTimeout(() => {
            requestTokenCount(index, message.content);
        }, DEBOUNCE_RECOUNT_MS);

        return () => clearTimeout(timeout);
    }, [message.content]);

    function handleContainerClick(e: React.MouseEvent<HTMLDivElement>) {
        if (e.target === e.currentTarget) {
            textareaRef.current?.focus();
        }
    }

    return (
        <div className={`message-row message-${message.role}`} onClick={handleContainerClick}>
            <div className="message-actions">
                <button
                    onClick={() => moveMessage(index, "up")}
                    title="Move up"
                    disabled={running || index === 0}
                >▲</button>
                <button
                    onClick={() => {
                        if(confirm("Delete this message?")) deleteMessage(index);
                    }}
                    disabled={running}
                    title="Delete"
                >✕</button>
                <button
                    onClick={() => moveMessage(index, "down")}
                    title="Move down"
                    disabled={running || index === lastIndex}
                >▼</button>
            </div>

            <div className={`message message-${message.role}`}>
                <div className="message-controls" onClick={handleContainerClick}>
                    <select
                        disabled={running}
                        value={message.role}
                        className="role-select"
                        onChange={(e) =>
                            updateMessage(index, {
                                role: e.target.value as Message["role"],
                                ...(e.target.value === "thinking" && { includeInQuery: false }),
                            })
                        }
                    >
                        <option value="system">system</option>
                        <option value="user">user</option>
                        <option value="assistant">assistant</option>
                        <option value="thinking">thinking</option>
                    </select>

                    <label>
                        <input
                            className="include-in-query"
                            type="checkbox"
                            checked={message.includeInQuery}
                            onChange={(e) =>
                                updateMessage(index, {
                                    includeInQuery: e.target.checked,
                                })
                            }
                            title="Include in Query"
                        />
                        {message.role === "thinking" && "Include in prompt "}
                        <span className="message-card-info">{message.tokens ?? 0} tokens</span>
                    </label>
                    <button
                        type="button"
                        className="markdown-toggle"
                        onClick={() => updateMessage(index, { previewMarkdown: !message.previewMarkdown })}
                    >
                        {message.previewMarkdown ? "Edit" : "Preview Markdown"}
                    </button>
                </div>

                {message.previewMarkdown ? (
                    <div className="markdown-preview">
                        <Markdown
                            remarkPlugins={[remarkGfm]}
                            components={{
                                a: ({ href, children }) => (
                                    <a href={href} target="_blank" rel="noreferrer">{children}</a>
                                ),
                                img: ({ src, alt }) => (
                                    <a href={src} target="_blank" rel="noreferrer">{alt || "View image"}</a>
                                ),
                            }}
                        >
                            {message.content}
                        </Markdown>
                    </div>
                ) : (
                    <textarea
                        ref={textareaRef}
                        value={message.content}
                        onChange={(e) =>
                            updateMessage(index, {
                                content: e.target.value,
                            })
                        }
                        rows={Math.max(3, message.content.split("\n").length)}
                    />
                )}
            </div>
        </div>
    )
}
