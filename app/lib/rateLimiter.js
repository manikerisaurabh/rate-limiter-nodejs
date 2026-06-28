const Redis = require("ioredis");

const redis = new Redis({
    host: process.env.REDIS_HOST || "redis",
    port: Number(process.env.REDIS_PORT || 6379),
});

// How many requests are allowed per user inside the rolling window.
const WINDOW_SIZE = Number(process.env.RATE_WINDOW_SECONDS || 60);
const MAX_REQUESTS = Number(process.env.RATE_MAX_REQUESTS || 10);

/*
 * Sliding-window-log rate limiter, executed atomically inside Redis.
 *
 * The whole point of this project is that 3 separate Node servers must share
 * ONE limit. If we ran ZREMRANGEBYSCORE -> ZCARD -> ZADD as 3 separate calls
 * from Node, two requests landing on two different servers at the same time
 * could both read "count = 9" and both be allowed, blowing past the limit.
 *
 * Running the check-and-increment as a single Lua script makes it atomic:
 * Redis runs it start-to-finish without interleaving other commands, so the
 * limit holds no matter how many app servers point at this Redis.
 */
const SLIDING_WINDOW = `
local key        = KEYS[1]
local now        = tonumber(ARGV[1])
local window_ms  = tonumber(ARGV[2])
local max        = tonumber(ARGV[3])
local member     = ARGV[4]

-- Drop entries that fell out of the back of the window.
redis.call('ZREMRANGEBYSCORE', key, 0, now - window_ms)

local count = redis.call('ZCARD', key)

if count < max then
    redis.call('ZADD', key, now, member)
    redis.call('PEXPIRE', key, window_ms)
    return {1, max - count - 1}   -- {allowed, remaining}
end

return {0, 0}                      -- {blocked, remaining}
`;

module.exports = async (req, res, next) => {
    try {
        const userId = req.headers["x-user-id"] || req.ip || "anonymous";
        const key = `rate-limit:${userId}`;

        const now = Date.now();
        const member = `${now}-${Math.random()}`;

        const [allowed, remaining] = await redis.eval(
            SLIDING_WINDOW,
            1,
            key,
            now,
            WINDOW_SIZE * 1000,
            MAX_REQUESTS,
            member
        );

        res.set("X-RateLimit-Limit", String(MAX_REQUESTS));
        res.set("X-RateLimit-Remaining", String(remaining));

        if (allowed === 0) {
            res.set("Retry-After", String(WINDOW_SIZE));
            return res.status(429).json({
                ok: false,
                server: process.env.HOSTNAME,
                message: `Rate limit exceeded. Max ${MAX_REQUESTS} requests / ${WINDOW_SIZE}s.`,
            });
        }

        next();
    } catch (err) {
        console.error(err);
        return res.status(500).json({ ok: false, message: "Internal Error" });
    }
};
