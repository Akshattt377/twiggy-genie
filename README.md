# Twiggy Genie

## Run
    npm install
    cp .env.example .env
    npm run seed
    npm test
    npm run dev

## Test token
    curl -X POST localhost:3000/api/eval/token -H 'content-type: application/json' \
      -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'

## MCP server
Endpoint: `POST /mcp` (Streamable HTTP, stateless). Header: `Authorization: Bearer <token>`.

Test with MCP Inspector: run `npx @modelcontextprotocol/inspector`, choose Streamable HTTP,
enter `http://localhost:3000/mcp` and paste the token as the bearer token.
