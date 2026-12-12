# Changelog

## 2026-12-12

- **Added Gemini 3.5 Flash-Lite** (`gemini-3.5-flash-lite`, Google AI Studio free tier). It has its own daily quota, separate from the other Flash-Lite models, so it adds about 500 free calls a day. Google's quota errors report a limit of 500 requests/day. Google doesn't publish its per-minute limit, so none is set. It answered a direct test in about 0.7 s.
- Placed it next to the other Flash-Lite models in the `fast`, `smart`, `long` and `json` lanes, so it shares load with them.
- Checked every existing model: all are listed and answering (OpenRouter Gemma gave a one-off "rate-limited upstream" 429, which is normal). No models retired. No key problems.
- Tested `gemma-4-26b-a4b-it` as well. It responds, but its replies include its raw "thought" text, so it was not added.
- Limits for Groq, OpenRouter (50/day, 20/min shared) and Cloudflare (10,000 neurons/day) match the providers' docs; unchanged.

Suggested commit message: `Add Gemini 3.5 Flash-Lite (+~500 free calls/day) to fast, smart, long and json lanes`
