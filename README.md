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
