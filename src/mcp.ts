import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import * as shop from './shop.js';
import { ALLERGENS } from './safety.js';

const Dish = z.object({
  dishId: z.string(), name: z.string(), restaurantId: z.string(), restaurant: z.string(), cuisine: z.string(),
  price: z.number(), rating: z.number(), spiceLevel: z.number(), vegType: z.string(),
  allergens: z.array(z.string()), etaMinutes: z.number(),
});
const Cart = {
  items: z.array(Dish.extend({ quantity: z.number(), warnings: z.array(z.string()) })),
  total: z.number(), budget: z.number(), overBudget: z.boolean(), needsExtraConfirmation: z.boolean(),
  avoiding: z.array(z.string()),
};
const Order = { orderId: z.string(), status: z.string(), total: z.number(), items: Cart.items };
const avoid = z.array(z.enum(ALLERGENS)).optional().describe('Allergens the user asked to avoid in this conversation');

function buildServer(u: shop.User) {
  const server = new McpServer({ name: 'twiggy', version: '1.0.0' });
  const tool = (name: string, description: string, inputSchema: z.ZodRawShape, outputSchema: z.ZodRawShape,
    run: (args: any) => Promise<object>) => {
    server.registerTool(name, { description, inputSchema, outputSchema }, (async (args: any) => {
      try {
        const out = (await run(args)) as Record<string, unknown>;
        return { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out };
      } catch (e) {
        if (!(e instanceof shop.ShopError)) console.error(e);
        const code = e instanceof shop.ShopError ? e.code : 'request_failed';
        return { content: [{ type: 'text', text: `Error: ${code}` }], isError: true };
      }
    }) as any);
  };

  tool('search_restaurants',
    "Find dishes, with their restaurants, in the user's city. Results already respect the user's diet, allergies and closed restaurants.",
    { text: z.string().optional().describe('Part of a dish name'), restaurant: z.string().optional(), cuisine: z.string().optional(),
      vegOnly: z.boolean().optional(), maxPrice: z.number().optional(), minRating: z.number().optional(),
      maxEtaMinutes: z.number().optional(), minSpice: z.number().optional().describe('0 to 5'), maxSpice: z.number().optional(),
      avoidAllergens: avoid, limit: z.number().int().min(1).max(30).optional() },
    { results: z.array(Dish) },
    async (a) => ({ results: await shop.search(u, a) }));

  tool('get_menu', 'Safe dishes of one restaurant. An empty list means it is closed or has nothing safe for this user.',
    { restaurantId: z.string() }, { dishes: z.array(Dish) },
    async (a) => ({ dishes: await shop.menu(u, a.restaurantId) }));

  tool('add_to_cart', 'Set the quantity of a dish in the cart (not an increment). 0 removes it. One restaurant per cart.',
    { dishId: z.string(), quantity: z.number().int().min(0).max(20), avoidAllergens: avoid }, Cart,
    (a) => shop.setCartItem(u, a));

  tool('view_cart', 'Show the cart.', {}, Cart, () => shop.viewCart(u));

  tool('preview_order', 'Get a confirmationId (valid 5 minutes). Show the preview to the user and wait for their yes.',
    {}, { confirmationId: z.string(), expiresInSeconds: z.number(), ...Cart }, () => shop.previewOrder(u));

  tool('place_order', 'Place the previewed order. Call only after the user has explicitly agreed.',
    { confirmationId: z.string(),
      confirmLargeOrder: z.boolean().optional().describe('True only if the user separately confirmed a total above ₹2000') },
    Order, (a) => shop.placeOrder(u, a.confirmationId, a.confirmLargeOrder));

  tool('track_order', 'Current status of an order.', { orderId: z.string() }, Order, (a) => shop.trackOrder(u, a.orderId));
  tool('cancel_order', 'Cancel an order that is not yet being prepared.', { orderId: z.string() }, Order,
    (a) => shop.cancelOrder(u, a.orderId));
  return server;
}

// Stateless: a fresh server per request, bound to the authenticated user.
export const mcpHandler: RequestHandler = async (req, res) => {
  const server = buildServer(res.locals.user);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => void server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
};
