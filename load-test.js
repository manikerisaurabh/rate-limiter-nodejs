/*
 * Fires N requests at the load-balanced endpoint and prints what happened.
 * The point: requests are spread across app1/app2/app3 by Nginx, but the
 * rate limit is shared (via Redis), so after the limit you get 429s no
 * matter which server answers.
 *
 *   node load-test.js [count] [url]
 *   node load-test.js 15 http://localhost:8080/api
 */

const COUNT = Number(process.argv[2] || 15);
const URL = process.argv[3] || "http://localhost:8080/api";
const USER = "demo-user";

const C = {
    reset: "\x1b[0m",
    green: "\x1b[32m",
    red: "\x1b[31m",
    cyan: "\x1b[36m",
    gray: "\x1b[90m",
    bold: "\x1b[1m",
};

async function main() {
    console.log(
        `\n${C.bold}Sending ${COUNT} requests to ${URL}${C.reset} ` +
            `${C.gray}(user: ${USER})${C.reset}\n`
    );

    const servers = {};
    let ok = 0;
    let blocked = 0;

    for (let i = 1; i <= COUNT; i++) {
        try {
            const res = await fetch(URL, { headers: { "x-user-id": USER } });
            const body = await res.json();
            const remaining = res.headers.get("x-ratelimit-remaining");
            const server = body.server || "?";
            servers[server] = (servers[server] || 0) + 1;

            const allowed = res.status === 200;
            if (allowed) ok++;
            else blocked++;

            const color = allowed ? C.green : C.red;
            const tag = allowed ? "200 OK     " : "429 BLOCKED";
            console.log(
                `${C.gray}#${String(i).padStart(2, "0")}${C.reset}  ` +
                    `${color}${tag}${C.reset}  ` +
                    `server=${C.cyan}${server}${C.reset}  ` +
                    `${C.gray}remaining=${remaining}${C.reset}`
            );
        } catch (err) {
            console.log(`#${i}  ERROR  ${err.message}`);
        }
    }

    console.log(`\n${C.bold}Summary${C.reset}`);
    console.log(`  ${C.green}Allowed: ${ok}${C.reset}   ${C.red}Blocked: ${blocked}${C.reset}`);
    console.log(`  Requests per server: ${C.cyan}${JSON.stringify(servers)}${C.reset}`);
    console.log(
        `  ${C.gray}Note: the limit is shared across all servers because it lives in Redis.${C.reset}\n`
    );
}

main();
