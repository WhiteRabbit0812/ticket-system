// `npm run live` — start the live site with server/.env.live (SPEC 15).
// ENV_FILE must be set before config.js loads, hence the dynamic import.
process.env.ENV_FILE ??= '.env.live';
await import('./index.js');
