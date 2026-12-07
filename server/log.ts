/** One JSON object per line: every hosting service can search and alert on this. Never log nicknames or answers. */
export function log(level: 'info' | 'warn' | 'error', msg: string, extra: Record<string, unknown> = {}) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, msg, ...extra });
  (level === 'error' ? console.error : console.log)(line);
  const hook = process.env.ERROR_WEBHOOK_URL;
  if (level === 'error' && hook) fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: `HOMIverse: ${msg}`, ...extra }) }).catch(() => {});
}
