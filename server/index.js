import "dotenv/config";
import express from "express";
import session from "express-session";
import fs from "fs";
import { homedir } from "node:os";
import path from "path";
import pkg from "@dqbd/tiktoken";
const { encoding_for_model } = pkg;

const app = express();
const PORT = 3001;
const OLLAMA_HOST = "http://localhost:11434";
const configuredDir = process.env.CONVERSATION_DIR || "./conversations";
const CONVERSATIONS_DIR = path.resolve(
    configuredDir === "~" || configuredDir.startsWith("~/")
        ? path.join(homedir(), configuredDir.slice(2))
        : configuredDir
);

if (!process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET is not set in .env");
}
if (!fs.existsSync("users.json")) {
    throw new Error("users.json missing - copy from users.example.json");
}

fs.mkdirSync(CONVERSATIONS_DIR, { recursive: true });

import { authenticate } from "./auth.js";

app.use(express.json({ limit: "10mb" }));

app.use(
    session({
        name: "ollama-violetized-webui-session",
        secret: process.env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            sameSite: "lax",
        },
    })
);

app.post("/api/login", (req, res) => {
    var username, password;
    try {
        username = req.body.username;
        password = req.body.password;
    } catch (ex) {
        console.log('Unable to find username and or password in req.body');
        console.log(ex);
        return res.status(400).json({ error: 'Invalid request body format'});
    }

    if (!authenticate(username, password)) {
        return res.status(401).json({ error: "Invalid credentials" });
    }

    req.session.user = { username };

    res.json({ ok: true });
});

app.post("/api/logout", (req, res) => {
    req.session.destroy(() => {
        res.json({ ok: true });
    });
});

function requireAuth(req, res, next) {
    if (!req.session.user) {
        return res.status(401).json({ error: "Not authenticated" });
    }
    next();
}

app.get("/api/me", (req, res)=> {
    if (!req?.session?.user) {
        return res.status(401).end();
    }
    res.json(req.session.user);
});

app.use("/api", requireAuth);

/**
 * GET /api/models
 */
app.get("/api/models", async (_req, res)=> {
    try {
        const response = await fetch(OLLAMA_HOST + "/api/tags");
        const data = await response.json();
        res.json(data);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to reach Ollama" });
    }
});

app.post("/api/models/thinking", async (req, res) => {
    const { model } = req.body;
    try {
        const response = await fetch(OLLAMA_HOST + "/api/show", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ model }),
            signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) return res.status(response.status).end();
        const info = await response.json();
        let values = info.thinking?.values;
        if (!Array.isArray(values)) {
            // Older Ollama versions expose only a capability flag.
            values = [];
            if (info.capabilities?.includes("thinking")) {
                values = info.details?.family === "gptoss" || /(^|\/)gpt-oss(:|$)/i.test(model)
                    ? ["low", "medium", "high"]
                    : [false, true];
            }
        }
        res.json({ values });
    } catch {
        res.status(502).json({ error: "Could not check thinking options" });
    }
});

/**
 * POST /api/conversations
 * body: { name: string, model: string }
 */
app.post("/api/conversations", (req, res) => {
    const { name, model } = req.body;

    if (!name || !model) {
        return res.status(400).json({ error: "Missing name or model" });
    }

    const safeName = name.replace(/[^a-z0-9_-]/gi, "_");
    const filePath = path.join(CONVERSATIONS_DIR, `${safeName}.json`);

    if (fs.existsSync(filePath)) {
        return res.status(409).json({ error: "Conversation already exists" });
    }

    const conversation = {
        name,
        model,
        createdAt: new Date().toISOString(),
        messages: [],
    };

    fs.writeFileSync(filePath, JSON.stringify(conversation, null, 2));

    res.status(201).json({ success: true, name: safeName });
});

/**
 * GET /api/conversations
 * Lists existing conversations
 */
app.get("/api/conversations", (_req, res)=> {
    try {
        const files = fs.readdirSync(CONVERSATIONS_DIR);

        const conversations = files
            .filter((f)=> f.endsWith(".json"))
            .map((filename)=> {
                const filePath = path.join(CONVERSATIONS_DIR, filename);
                const data = JSON.parse(fs.readFileSync(filePath, "utf8"));

                return {
                    file: filename,
                    name: data.name,
                    model: data.model,
                    createdAt: data.createdAt,
                };
            });

            res.json({ conversations });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to list conversations" });
    }
});

/**
 * GET /api/conversations/:file
 * Loads a single conversation JSON
 */
app.get("/api/conversations/:file", (req, res)=> {
    const { file } = req.params;

    // Prevent path traversal
    if (!/^[a-zA-Z0-9_.-]+\.json$/.test(file)) {
        return res.status(400).json({ error: "Invalid filename" });
    }

    const filePath = path.join(CONVERSATIONS_DIR, file);

    if (!fs.existsSync(filePath)) {
        return res. status(404).json({ error: "Conversation not found" });
    }

    try {
        const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: "Failed to read conversation" });
    }
});

/**
 * POST /api/conversations/:file/messages
 */
app.post("/api/conversations/:file/messages", (req, res) => {
    const { file } = req.params;

    // Prevent path traversal
    if (!/^[a-zA-Z0-9_.-]+\.json$/.test(file)) {
        return res.status(400).json({ error: "Invalid filename" });
    }

    const filePath = path.join(CONVERSATIONS_DIR, file);

    if (!fs.existsSync(filePath)) {
        return res. status(404).json({ error: "Conversation not found" });
    }

    try {
        const convo = JSON.parse(fs.readFileSync(filePath, "utf-8"));

        const newMessage = {
            role: convo.messages.length == 0 ? "system" : "user",
            content: "",
            includeInQuery: true,
        };

        convo.messages.push(newMessage);

        fs.writeFileSync(filePath, JSON.stringify(convo, null, 2));

        res.json(newMessage);
    } catch (err) {
        res.status(500).json({ error: "Failed to append message to conversation" });
    }
});

/**
 * PUT /api/conversations/:file
 * Update a conversation
 */
app.put("/api/conversations/:file", (req, res) => {
    const { file } = req.params;

    // Prevent path traversal
    if (!/^[a-zA-Z0-9_.-]+\.json$/.test(file)) {
        return res.status(400).json({ error: "Invalid filename" });
    }

    const filePath = path.join(CONVERSATIONS_DIR, file);

    if (!fs.existsSync(filePath)) {
        return res. status(404).json({ error: "Conversation not found" });
    }

    try {
        fs.writeFileSync(filePath, JSON.stringify(req.body, null, 2));
        res.json({ ok: true });
    } catch (err) {
        res.status(500).json({ error: "Failed to update conversation" });
    }
});

/**
 * POST /api/run/:file
 * Generate the next message in the conversation
 */
app.post("/api/run/:name", async (req, res) => {
    const { model, messages, think } = req.body;

    const ollamaRes = await fetch(OLLAMA_HOST + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            model,
            messages,
            think,
            stream: true,
        }),
    });

    res.status(ollamaRes.status);
    res.setHeader("Content-Type", "application/x-ndjson");
    res.setHeader("Cache-Control", "no-cache");

    // Preserve UTF-8 sequences that span network chunks.
    for await (const chunk of ollamaRes.body) {
        res.write(chunk);
    }
    res.end();
});

/**
 * POST /api/tokens
 * Counts the tokens in the given model
 */
app.post("/api/tokens", (req, res) => {
  const { text } = req.body;
  const encoding = encoding_for_model("gpt2");
  res.json({ tokens: encoding.encode(text).length });
});

app.listen(PORT, ()=> {
    console.log(`Backend listening on http://localhost:${PORT}`);
});
