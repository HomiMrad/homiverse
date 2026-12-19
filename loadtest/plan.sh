#!/usr/bin/env bash
# Test 2: join the room hosted from Budapest with 32 phones from this runner
npx tsx tests/load-remote.ts --url https://homiverse.onrender.com --pin 116402 --players 32 --tag Far --label mixed-far-half --out loadtest/results-2-mixed.json
