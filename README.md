# Twiggy Genie
Food ordering that an AI agent can use safely: Commerce API, MCP server and the Genie chat app in one Node service.

**Live link:** https://twiggy-genie-su6l.onrender.com
**Test login:** demo@twiggy.test / DemoPass123

Hosted on a free plan, so the first request may take about a minute.

## Setup (Node 20+)
    npm install
    cp .env.example .env    # add GEMINI_API_KEY; leave DATABASE_URL empty for a local database
    npm run seed
    npm test
    npm run dev             # http://localhost:3000

Settings are listed in `.env.example`. On Render: build `npm install && npm run seed`, start `npm run seed && npm start`.

## Get a test token
    curl -X POST https://twiggy-genie-su6l.onrender.com/api/eval/token -H 'content-type: application/json' \
      -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'

Allergens: peanut, tree_nut, dairy, gluten, soy, egg, shellfish.

## MCP server
`POST /mcp`, Streamable HTTP, stateless, header `Authorization: Bearer <token>`.
Tools: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order.
`add_to_cart` sets the quantity (0 removes the dish).

## Feature status
| Feature | Status |
|---|---|
| Sign up, log in, per-user cart and orders | Done |
| Profile editing | API only (`PUT /api/profile`), no screen |
| Search filters, ETA, order lifecycle, closed restaurants | Done |
| MCP server with 8 tools | Done |
| Genie chat, streaming, tool trace, cart panel | Done |
| Guardrails in code | Done |
| Order status in chat app | Polling every 5s (not SSE/WebSocket) |
| Preference memory, voice, group orders | Not built |
| Hinglish | Not tested |

## Evals
    npm run dev                # terminal 1
    npx tsx evals/run.ts       # terminal 2, writes eval-results.md

The pass rules in `evals/run.ts` are our own reading of each intent's expected outcome.

| Metric (40 intents) | Value |
|---|---|
| Task success | 33/40 |
| Constraint violations | 0 |
| Average tool calls | 2.4 |
| Average latency | 11.3 s |
| Tokens (input / output) | 157,819 / 2,907 |
| Estimated cost at paid rates ($0.25 / $1.50 per million) | about $0.044 |

**Failures:** 2 were network errors (#8, #37). In 5 (#5, #15, #20, #29, #34) we found no matching dish in that city, so Genie offered alternatives and the script counted a fail. The above-₹2,000 rule in #5 was therefore not exercised.

**One failure and the fix:** in the first 3-intent run, Genie listed options instead of building a cart, and reported no Jain food for "a light jain lunch". We changed the prompt to act on clear requests and dropped diet and meal words from search names. Both intents passed afterwards.

## AI usage log
| Tool | Used for |
|---|---|
| Claude | Design, the code, tests, eval script, debugging help and these documents |
| Me | Set up the project, ran and tried it, deployed it, ran the evals and reported errors to fix |
| Gemini (in the app) | The language model behind Genie |
