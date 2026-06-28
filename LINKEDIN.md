# LinkedIn content kit

Everything you need to turn this project into a LinkedIn post: a short post, a longer
article, and an exact shot-list for the screenshots.

---

## 📸 Screenshots — already generated for you

Ready-to-post images live in [`screenshots/`](screenshots/). They were captured from
the actual running stack:

| File | What it shows |
| ---- | ------------- |
| `00-architecture.png` | The architecture diagram (client → Nginx → 3 apps → Redis). |
| `01-dashboard.png` | The live dashboard after a flood: **Allowed 10 / Blocked 5 / Servers hit 3**. |
| `02-terminal-demo.png` | The 200→429 terminal demo (the money shot). |
| `03-atomicity-proof.png` | 50 concurrent requests → exactly 10 allowed (no race). |

> **Carousel order (recommended):** `00 → 02 → 01 → 03` tells the cleanest story —
> *here's the design → here's it working → here's the visual → here's why it's correct.*
> Drop the four PNGs into a free tool like Canva (or "print to PDF") to make a carousel.

### Re-capturing them yourself

If you tweak anything and want to refresh the images, just re-run the demos and
screenshot your own terminal/browser:

- **Terminal demo:** `node load-test.js 15 http://localhost:8090/api`
- **Dashboard:** open <http://localhost:8090/> → click **Flood (20 requests)**
- **Atomicity:** the 50-concurrent one-liner from `README.md`
- **Containers running (optional):** `docker compose ps`

---

## ✍️ Short post (paste straight into LinkedIn)

> A rate limiter that works perfectly on one server can quietly break the moment you add a second one. I wanted to actually watch that happen, so I built it.
>
> The starting point was simple: an Express API with a "max 10 requests per minute per user" rule, counting requests in memory. On a single server it behaves exactly how you'd want. The 11th request in a minute gets a 429.
>
> Then I put 3 copies of that server behind an Nginx load balancer, which is closer to how things actually run in production. And the limit stopped holding.
>
> The reason took me a second to see. Nginx spreads requests across the 3 servers, so each one only sees about a third of a user's traffic and counts on its own. Nobody has the full picture, so a user can push through way more than 10. With 3 servers, roughly 3x.
>
> Fix part one: stop counting inside the app and move the counter to Redis, so all three servers check the same number.
>
> Fix part two, the one that's easy to miss: if the check happens in separate steps (read the count, then add one), two requests hitting two servers at the same instant can both read "9" and both get let in. So I moved the whole check into a single Lua script that Redis runs atomically. No gap to slip through.
>
> The test I cared about: 50 requests fired at the exact same time, limit of 10. Exactly 10 got through, every run. A leaky version would let 11 or 12 or 15 past.
>
> Stack: Node + Express, Nginx, Redis, all on Docker Compose. Code is in the comments if you want to try breaking it.
>
> #SystemDesign #NodeJS #Redis #BackendDevelopment #Docker

(First comment: link to your GitHub repo.)

---

## 📄 Long-form article

### Title
**What breaks in your rate limiter the moment you add a second server**

### Body

Most rate limiting code looks fine until there's more than one server running it.

Here's where I started. A normal Express API, one middleware that says "no more than 10 requests a minute per user," and a counter kept in memory. On a single server it does exactly what you'd expect. The 11th request inside a minute gets a 429 and that's that.

Then I put three copies of that same server behind an Nginx load balancer, which is how most apps actually run once they get any real traffic. And the limit fell apart.

The reason is obvious once you see it. Nginx spreads incoming requests across the three servers. Each server only ever sees a slice of a given user's traffic, and each one is counting on its own. No single server has the full picture, so a user who's supposed to get 10 requests can push through a lot more than that. With three servers it works out to about three times the limit, and it only gets worse the more you scale out.

So the counter can't live inside the app. It has to live somewhere all the servers can see. I moved it into Redis. Now every server runs the same check against the same number, no matter which one Nginx happens to hand a request to.

That solved the visible problem and left a sneakier one underneath.

My first Redis version did the check in a few separate calls: clear out the entries that aged out of the window, count what's left, and if there's room, add the new request. Reasonable looking code. The trouble is those are separate steps. If two requests land on two different servers at the same moment, both can read the count as 9, both decide there's room for one more, and both get added. You're letting too many through again, just inside a much smaller window of time. It's the kind of bug that passes every test you run by hand and then shows up under real load.

The fix is to make the whole check one indivisible operation. Redis can run a Lua script atomically, meaning it runs the script start to finish without letting any other command in between. So I moved the entire "clear, count, decide, add" sequence into a single script. Now there's no moment where a second request can read a stale count.

For the algorithm I went with a sliding window. Each user gets a sorted set in Redis, every request goes in stamped with its time, and anything older than the window gets dropped on the next call. It avoids the edge case you get with a plain fixed window, where someone can fire a full limit right at the end of one minute and another full limit at the start of the next and technically never break the rule.

Then I tried to actually convince myself it worked, because "looks right" and "is right" are different things here.

First test, the simple one. 15 requests one after another at a limit of 10 per minute. The first 10 came back 200, the next 5 came back 429. And the ones that got blocked were handled by different servers than the ones that succeeded, which is exactly the behavior I was after. The limit is shared across all of them now.

Second test, the one that actually matters. I fired 50 requests all at the same time and counted how many made it through. If there was any race left in the logic, I'd see 11, or 12, or 15. I saw exactly 10. Ran it again and again, still 10.

A few things that stuck with me after this:

Sharing state is the easy part. Doing it correctly is the part that bites you. Moving the counter to Redis took five minutes. The bug worth talking about was the race, and it only ever showed up under concurrency.

"Atomic" carries a lot of weight in that sentence. A read followed by a write is two operations, and in a distributed system you have to assume something will happen in between. Lua scripts (or WATCH/MULTI) are how you close that gap in Redis.

And you really can learn this on a laptop. The whole thing runs on Docker Compose. No cloud, no bill, just a few containers and a load balancer in front of them.

If you're prepping for system design interviews, building something like this yourself sticks a lot harder than reading about it. The code is on my GitHub, link in the comments. Clone it and see if you can get more than 10 requests through.

#SystemDesign #NodeJS #Redis #Docker #DistributedSystems

---

## 💬 Suggested first comment

> Repo: <your-github-link-here>
>
> It's Node + Express, Nginx, Redis, all on Docker Compose. Clone it, run `docker compose up --build`, then `node load-test.js` and watch the 429s start.

---

## A note on voice

I kept this in a plain, first-person "here's what I ran into" tone on purpose, because
that reads as a real person far more than a polished writeup does. Before you post, read
it out loud once and change a line or two to sound like *you* (a detail about why you
built it, where you got stuck, what surprised you). One genuine specific beats a whole
paragraph of clean prose.
