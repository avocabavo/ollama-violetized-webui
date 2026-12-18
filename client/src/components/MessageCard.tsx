import { useEffect, useId, useRef } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { collapsed, type Message } from "../types.ts";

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
    const isCollapsed = message[collapsed] ?? false;
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);

    const deleteDialog = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const estimatedTokens = message.tokens ?? Math.ceil(message.content.length / 4);

    useEffect(()=> {
        const el = textareaRef.current;
        if (!el) return;

        el.style.height = "auto";
        el.style.height = `${el.scrollHeight}px`;
    }, [message.content, message.previewMarkdown, isCollapsed]);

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
        <div className={`message-row message-${message.role}`} data-collapsed={isCollapsed} onClick={handleContainerClick}>
            <div className="message-actions">
                <button
                    onClick={() => moveMessage(index, "up")}
                    title="Move up"
                    disabled={running || index === 0}
                >▲</button>
                <button
                    onClick={() => {
                        if (!message.content.trim()) {
                            deleteMessage(index);
                            return;
                        }
                        deleteDialog.current?.showModal();
                        requestTokenCount(index, message.content);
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

            <dialog
                ref={deleteDialog}
                className="delete-dialog"
                aria-labelledby={titleId}
                onClick={event => {
                    if (event.target === event.currentTarget) event.currentTarget.close();
                }}
            >
                <div className="delete-dialog-body">
                    <h2 id={titleId}>Delete this {message.role} message?</h2>
                    <p>
                        Estimated size: <strong>{estimatedTokens.toLocaleString()} {estimatedTokens === 1 ? "token" : "tokens"}</strong>
                    </p>
                    <div className="delete-dialog-actions">
                        <button type="button" onClick={() => deleteDialog.current?.close()}>
                            CANCEL
                        </button>
                        <button
                            type="button"
                            className="confirm-delete"
                            onClick={() => {
                                deleteDialog.current?.close();
                                deleteMessage(index);
                            }}
                        >
                            DELETE
                        </button>
                    </div>
                </div>
            </dialog>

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
                        className="card-toggle"
                        aria-expanded={!isCollapsed}
                        onClick={() => updateMessage(index, { [collapsed]: !isCollapsed })}
                    >
                        {isCollapsed ? "Expand" : "Collapse"}
                    </button>
                    <button
                        type="button"
                        hidden={isCollapsed}
                        className="card-toggle"
                        onClick={() => updateMessage(index, { previewMarkdown: !message.previewMarkdown })}
                    >
                        {message.previewMarkdown ? "Edit" : "Preview Markdown"}
                    </button>
                </div>

                {isCollapsed ? null : message.previewMarkdown ? (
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
                                tokens: undefined,
                            })
                        }
                        rows={Math.max(3, message.content.split("\n").length)}
                    />
                )}
            </div>
        </div>
    )
}
