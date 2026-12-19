#!/usr/bin/env bash
# Test 3: everybody far away (this runner hosts too); 20 phones also on bad mobile data
npx tsx tests/load-remote.ts --url https://homiverse.onrender.com --players 65 --far 20 --delay 300 --jitter 200 --loss 5 --tag Far --label far-65 --out loadtest/results-3-far.json
# bonus: Floor is Lava, the mode that sends the most, with 65 towers
npx tsx tests/load-remote.ts --url https://homiverse.onrender.com --players 65 --far 0 --mode lava --rounds 8 --tag Lava --label lava-65 --out loadtest/results-3-lava.json
