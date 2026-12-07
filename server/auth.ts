import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Db } from './db.ts';
import { Limiter } from './limit.ts';

const scrypt = (code: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scryptCb(code.normalize('NFKC'), salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));
export async function hashCode(code: string) { const salt = randomBytes(16); return `scrypt:${salt.toString('base64url')}:${(await scrypt(code, salt)).toString('base64url')}`; }
export async function verifyCode(code: string, stored: string) {
  const [kind, salt, key] = stored.split(':');
  if (kind !== 'scrypt' || !salt || !key) return false;
  const want = Buffer.from(key, 'base64url'), got = await scrypt(code, Buffer.from(salt, 'base64url'));
  return want.length === got.length && timingSafeEqual(want, got);
}
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const COOKIE = 'homi_admin', HOURS = 8;

export class Auth {
  private hash = '';
  // failures only; a correct code never uses up attempts
  private fails = new Limiter(8, 15 * 60_000);
  private allFails = new Limiter(100, 15 * 60_000);
  constructor(private db: Db) {}

  /** Order: ADMIN_CODE_HASH, ADMIN_CODE, then a code generated on the first start and shown once in the console. */
  async init(): Promise<string | null> {
    if (process.env.ADMIN_CODE_HASH) { this.hash = process.env.ADMIN_CODE_HASH; return null; }
    if (process.env.ADMIN_CODE) {
      if (process.env.ADMIN_CODE.length < 10) throw new Error('ADMIN_CODE must have at least 10 characters');
      this.hash = await hashCode(process.env.ADMIN_CODE); return null;
    }
    const old = (await this.db.query<{ value: string }>(`SELECT value FROM settings WHERE key = 'admin_hash'`)).rows[0];
    if (old) { this.hash = old.value; return null; }
    const code = [1, 2, 3].map(() => randomBytes(3).toString('hex')).join('-');
    this.hash = await hashCode(code);
    await this.db.query(`INSERT INTO settings (key, value) VALUES ('admin_hash', $1)`, [this.hash]);
    return code;
  }
  private token(req: Request) { return req.headers.cookie?.split(';').map((c) => c.trim()).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1); }
  private cookie(req: Request, value: string, age: number) { return `${COOKIE}=${value}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${age}${req.secure ? '; Secure' : ''}`; }

  login = async (req: Request, res: Response) => {
    const ip = req.ip ?? '';
    if (this.fails.blocked(ip) || this.allFails.blocked('all')) return void res.status(429).json({ error: 'too_many_attempts' });
    const code = req.body?.code;
    if (typeof code !== 'string' || code.length > 200) return void res.status(400).json({ error: 'bad_request' });
    // counted before the slow hash, so parallel guesses cannot slip through
    this.fails.allow(ip); this.allFails.allow('all');
    if (!(await verifyCode(code.trim(), this.hash))) return void res.status(401).json({ error: 'wrong_code' });
    this.fails.reset(ip); this.allFails.reset('all');
    const token = randomBytes(32).toString('base64url');
    await this.db.query(`DELETE FROM admin_sessions WHERE expires_at < now()`);
    await this.db.query(`INSERT INTO admin_sessions VALUES ($1, now() + make_interval(hours => $2))`, [sha(token), HOURS]);
    res.setHeader('Set-Cookie', this.cookie(req, token, HOURS * 3600)).json({ ok: true });
  };
  logout = async (req: Request, res: Response) => {
    const t = this.token(req);
    if (t) await this.db.query(`DELETE FROM admin_sessions WHERE token_hash = $1`, [sha(t)]);
    res.setHeader('Set-Cookie', this.cookie(req, '', 0)).json({ ok: true });
  };
  guard = async (req: Request, res: Response, next: NextFunction) => {
    const t = this.token(req);
    const ok = t && (await this.db.query(`SELECT 1 FROM admin_sessions WHERE token_hash = $1 AND expires_at > now()`, [sha(t)])).rows.length;
    if (!ok) return void res.status(401).json({ error: 'not_signed_in' });
    next();
  };
}
