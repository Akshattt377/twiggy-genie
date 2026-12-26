# Architecture

```mermaid
flowchart LR
  U[User] --> W[Web app] -->|SSE| G[Genie agent]
  G <--> L[Gemini]
  G -->|MCP + user token| M[MCP server /mcp]
  X[External MCP client] -->|bearer token| M
  W --> A[Commerce API]
  M --> S[shop.ts + safety.ts]
  A --> S
  S --> D[(Postgres / PGlite)]
```

## Data model
| Table | Holds |
|---|---|
| users | login (scrypt hash), diet, allergens, city, location, budget |
| tokens | SHA-256 of each bearer token, expiry (7 days) |
| restaurants, dishes | seeded dataset |
| carts | one per user: dish quantities and extra allergens to avoid |
| previews | confirmation id, cart snapshot, 5-minute expiry, used flag |
| orders | cart snapshot, cancelled flag, creation time |

## Safety
- One function (`checkSafety`) filters search and menus, guards cart additions and rechecks before ordering.
- `place_order` needs a confirmation id that is unexpired, single-use and matches the current cart.
- Genie's model is not given `place_order`; the app calls it after the user types yes (twice above ₹2,000).
- Restaurant descriptions are never selected by the queries that feed the API, MCP or agent.
- Allergens, price and time limits typed in chat are also read by pattern matching and applied in code.

## Ask or act
The prompt tells Genie to ask one question only when a request is too vague or refers to nothing, and otherwise to build a cart and preview it. Ordering is controlled by code, not by this prompt.

## Trade-offs and limits
- One service: simpler to run and deploy, but the parts cannot scale separately.
- Status is computed from elapsed time: survives restarts, but every order moves at the same pace.
- Chat history is held in memory and is lost on restart.
- ETA is prep time plus straight-line distance at 25 km/h from the city centre by default.
- Only `is_open` is enforced unless `ENFORCE_HOURS=true`.
- An external MCP client can set `confirmLargeOrder` itself; the server cannot prove a human agreed.
- Chat limits are recognised only in common phrasings, and a price or time limit stays until a new one is given.
- No rate limiting.
