// Route and body limit of the Helius webhook, shared by the controller and app.setup.ts (which applies the limit).
export const WEBHOOKS_ROUTE = 'webhooks';
export const HELIUS_ROUTE = 'helius';
/** Own body limit of the route: a delivery batches several enhanced transactions (Express default is 100 kB). */
export const HELIUS_BODY_LIMIT = '2mb';
