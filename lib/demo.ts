/**
 * Open demo: when DEMO_MODE is "on", visitors skip the login and enter as a
 * guest (see app/demo/route.ts and the enter_demo database function).
 * Leave it unset anywhere real client data lives.
 */
export const DEMO = process.env.DEMO_MODE === "on";

/** Where to send someone who isn't signed in, or has no access. */
export const signInPath = (error?: string) => (DEMO ? "/demo" : error ? `/login?error=${error}` : "/login");
