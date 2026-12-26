import { app } from './app.js';
import { migrate, migrateShop } from './db.js';

await migrate();
await migrateShop();
const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`http://localhost:${port}`));
