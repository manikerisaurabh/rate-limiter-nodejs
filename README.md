# 🚦 Distributed Rate Limiter — Redis + Node.js + Nginx

A small but realistic system-design demo: **3 Node.js servers behind an Nginx load
balancer, all sharing a single rate limit through Redis.**

The interesting part isn't "rate limiting" — it's that the limit is *correct across
multiple servers*. A per-process counter would let a user send `3 × limit` requests
(one limit per server). Here the counter lives in Redis and is updated **atomically**
with a Lua script, so the limit holds no matter which server answers a request — even
under concurrent load.

---

## Architecture

```
                         ┌─────────────────────────────┐
                         │          Client             │
                         │  (browser / load-test.js)   │
                         └──────────────┬──────────────┘
                                        │  http://localhost:8090
                                        ▼
                         ┌─────────────────────────────┐
                         │           Nginx             │
                         │   load balancer (round-robin)│
                         └───┬───────────┬───────────┬──┘
                             │           │           │
                   ┌─────────▼──┐ ┌──────▼─────┐ ┌───▼────────┐
                   │   app1     │ │   app2     │ │   app3     │
                   │ Node/Express│ │Node/Express│ │Node/Express│
                   └─────────┬──┘ └──────┬─────┘ └───┬────────┘
                             │           │           │
                             └───────────┼───────────┘
                                         ▼
                              ┌────────────────────┐
                              │       Redis        │
                              │  shared sliding     │
                              │  window (atomic Lua)│
                              └────────────────────┘
```

Every app server runs the **same** rate-limit check, but the state (a sorted set per
user) lives only in Redis. The check-and-increment runs as a single Lua script so two
requests arriving on two different servers at the same millisecond can't both "win".

---

## How the rate limiter works

Algorithm: **sliding-window log**.

- Each request adds a timestamped member to a Redis sorted set `rate-limit:<userId>`.
- Old members (outside the window) are trimmed with `ZREMRANGEBYSCORE`.
- If the set already has `MAX_REQUESTS` members, the request is rejected with `429`.

All three steps run inside one Lua script (`redis.eval`), which Redis executes
atomically — this is what makes it safe across multiple servers. See
[`app/lib/rateLimiter.js`](app/lib/rateLimiter.js).

Defaults (configurable via env): **10 requests / 60 seconds** per user.

Response headers:

| Header | Meaning |
| --- | --- |
| `X-RateLimit-Limit` | Max requests in the window |
| `X-RateLimit-Remaining` | Requests left in the current window |
| `Retry-After` | Seconds to wait (only on `429`) |

The user is identified by the `x-user-id` header (falls back to client IP).

---

## Run it

```bash
docker compose up -d --build
```

Services:

| Service | URL / Port |
| --- | --- |
| Nginx (entry point) | http://localhost:8090 |
| Visual dashboard | http://localhost:8090/ |
| API (rate limited) | http://localhost:8090/api |
| Health (not limited) | http://localhost:8090/health |
| Redis | localhost:6379 |

> Port `8090` is used instead of the usual `8080` to avoid clashing with other
> local containers. Change it in `docker-compose.yml` if you like.

---

## Demonstrate it

### 1. Visual dashboard (best for screenshots)

Open <http://localhost:8090/> and click **Flood (20 requests)**. You'll see the first
10 turn green (`200`) and the rest turn red (`429`) — while the "Servers hit" counter
shows all 3 servers handled traffic.

### 2. Load-test script (best for terminal screenshots)

```bash
node load-test.js 15 http://localhost:8090/api
```

Example output:

```
#01  200 OK       server=app3  remaining=9
#02  200 OK       server=app1  remaining=8
...
#10  200 OK       server=app3  remaining=0
#11  429 BLOCKED  server=app1  remaining=0
#12  429 BLOCKED  server=app2  remaining=0
...
Summary
  Allowed: 10   Blocked: 5
  Requests per server: {"app3":5,"app1":5,"app2":5}
```

Notice the blocked requests are served by *different* servers than the allowed ones —
the limit is global, not per-server.

### 3. Prove atomicity (no race condition)

Fire 50 requests at once — exactly 10 should be allowed:

```bash
docker exec rl-redis redis-cli FLUSHALL
node -e 'Promise.all(Array.from({length:50},()=>fetch("http://localhost:8090/api",{headers:{"x-user-id":"burst"}}).then(r=>r.status))).then(c=>console.log(c.filter(x=>x===200).length,"allowed"))'
```

### Reset between demos

```bash
docker exec rl-redis redis-cli FLUSHALL
```

---

## Tear down

```bash
docker compose down
```

---

## Project layout

```
.
├── app/
│   ├── lib/rateLimiter.js   # atomic sliding-window limiter (Lua)
│   ├── public/index.html    # live demo dashboard
│   ├── server.js            # Express app
│   └── Dockerfile
├── nginx/nginx.conf         # round-robin load balancer
├── docker-compose.yml       # redis + 3 app servers + nginx
├── load-test.js             # flood the LB and print results
└── LINKEDIN.md              # article + post copy for sharing
```
