import { createInterface } from 'node:readline/promises';
import { hashCode } from './auth.ts';
const rl = createInterface({ input: process.stdin, output: process.stdout });
const code = (await rl.question('New administrator code (at least 10 characters): ')).trim();
rl.close();
if (code.length < 10) { console.error('Too short.'); process.exit(1); }
console.log(`\nSet this environment variable on the server:\n\nADMIN_CODE_HASH=${await hashCode(code)}\n`);
