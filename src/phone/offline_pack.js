// Browser preview never redirects local prompts to an external service.
export const supported = false;
export async function installed() { return false; }
export async function generate() { throw new Error("Requires the native app."); }
export const install = generate;
export const remove = generate;
export function cancel() {}
