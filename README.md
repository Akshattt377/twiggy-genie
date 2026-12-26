# Twiggy Genie
Food ordering that an AI agent can use safely: Commerce API, MCP server and the Genie chat app in one Node service.

**Live link:** TODO
**Test login:** TODO email / TODO password

## Setup (Node 20+)
    npm install
    cp .env.example .env    # add GEMINI_API_KEY; leave DATABASE_URL empty for a local database
    npm run seed
    npm test
    npm run dev             # http://localhost:3000

Settings are listed in `.env.example`.

## Get a test token
    curl -X POST http://localhost:3000/api/eval/token -H 'content-type: application/json' \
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

**Results:** TODO paste eval-results.md

**One failure and the fix:** in the first 3-intent run, Genie listed options instead of building a cart, and reported no Jain food for "a light jain lunch". We changed the prompt to act on clear requests and dropped diet and meal words from search names. TODO rerun result.

## AI usage log
| Tool | Used for | What I did |
|---|---|---|
| Claude | Design, most of the code, tests, eval script, these documents | Set up, ran and tried it, pasted errors back. TODO add your own review and changes |
| Gemini (in the app) | The language model behind Genie | |
