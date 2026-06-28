const path = require("path");
const express = require("express");
const rateLimiter = require("./lib/rateLimiter");

const app = express();
app.set("trust proxy", true);

// Health check is intentionally NOT rate limited.
app.get("/health", (req, res) => {
    res.json({ ok: true, server: process.env.HOSTNAME });
});

// Static dashboard used for the live demo / screenshots.
app.use(express.static(path.join(__dirname, "public")));

// Everything below here is rate limited (shared across all servers via Redis).
app.use(rateLimiter);

app.get("/api", (req, res) => {
    res.json({
        ok: true,
        server: process.env.HOSTNAME,
        message: "Success",
        time: new Date().toISOString(),
    });
});

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => {
    console.log(`Server ${process.env.HOSTNAME} listening on :${PORT}`);
});
