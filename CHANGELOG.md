# Changelog

## 2026-12-26

- **Fixed a double-counted Gemini quota.** `gemini-flash-lite-latest` is only another name for `gemini-3.5-flash-lite`: Google's quota error counts both against the same allowance. The file treated them as two allowances of 500 calls/day, so about 500 of those daily calls never existed. Both now share one pool (15/min, 500/day), and the alias is out of the lanes. Its id `gemini-flash-lite` still works for any app that names it directly.
- **Added Gemini 2.5 Flash-Lite** to the `fast`, `long` and `json` lanes. It has its own free quota, but a small one: 10/min and 20/day, both read from Google's quota errors. It answers in about 0.7 s.
- **Set Gemini 3.5 Flash-Lite's per-minute limit to 15** (was blank), from Google's quota error. Removed the alias's 250,000 tokens/min figure, which Google doesn't publish.
- **`json` lane backup:** added OpenRouter Nemotron ahead of OpenRouter Gemma. Gemma returned 429 "rate-limited upstream" on every call today; Nemotron returned valid JSON in 2 of 2 tests (5-9 s).
- **Cloudflare per-minute limit raised from 60 to 300**, as its docs state for free text models. The daily allowance (10,000 neurons) is unchanged, so this helps bursts, not daily totals.
- Groq (100/day, 10/min, 8,000 tokens/min per model) and OpenRouter (50/day, 20/min) match their docs; unchanged. No models retired, no key problems, no sign of charges.
- Not added: Gemini Helium (free, but 23 s and then a 503), Gemini 4 Hydrogen, 3.8 Flash and 3.6 Flash (free, but timed out at 25 s), Cloudflare gpt-oss-120b (no cheaper per answer than Llama 70B), and Cloudflare GLM 4.7 Flash and Gemma 4 26B (slow, one empty answer each).
- Watch: Google shuts down `gemini-3.1-flash-lite` on 7 May 2027.

Suggested commit message: `Fix shared Gemini Flash-Lite quota, add Gemini 2.5 Flash-Lite, add JSON backup`

## 2026-12-19

- **Corrected Groq's free limits** for all three Groq models (`gpt-oss-120b`, `gpt-oss-20b`, `qwen3.8-27b`). Groq's own response headers on this account now report **100 requests/day** and 8,000 tokens/minute per model. Groq's rate-limits page lists 10 requests/minute. The file had 1,000/day and 30/minute. The router now stops sending to Groq at its real limit and moves on to Gemini/Cloudflare. Before, it would have kept sending calls that Groq refused with 429 errors, and those failures could pause the lanes.
- Real free capacity on Groq is about 300 calls/day across the three models, not about 3,000. The other providers' calls/day are unchanged. Token limits (200,000/day per model) are unchanged.
- Checked every model: all are listed and answering. Gemini Flash and Gemma gave one-off 503 "overloaded" errors, and OpenRouter Gemma gave a one-off 429 "rate-limited upstream". Both are normal. No models retired, no key problems, no sign of charges.
- No model changes. Tested Cloudflare `gemma-4-26b-a4b-it`: it works, but it uses the same shared 10,000-neuron pool and gave no clear gain, so it was not added. Google publishes no per-model free numbers outside AI Studio, so the Gemini limits were left as they are. OpenRouter (50/day, 20/min) and Cloudflare (10,000 neurons/day) match their docs.

Suggested commit message: `Correct Groq free limits to 100 req/day, 10 req/min per model (from Groq headers)`

## 2026-12-12

- **Added Gemini 3.5 Flash-Lite** (`gemini-3.5-flash-lite`, Google AI Studio free tier). It has its own daily quota, separate from the other Flash-Lite models, so it adds about 500 free calls a day. Google's quota errors report a limit of 500 requests/day. Google doesn't publish its per-minute limit, so none is set. It answered a direct test in about 0.7 s.
- Placed it next to the other Flash-Lite models in the `fast`, `smart`, `long` and `json` lanes, so it shares load with them.
- Checked every existing model: all are listed and answering (OpenRouter Gemma gave a one-off "rate-limited upstream" 429, which is normal). No models retired. No key problems.
- Tested `gemma-4-26b-a4b-it` as well. It responds, but its replies include its raw "thought" text, so it was not added.
- Limits for Groq, OpenRouter (50/day, 20/min shared) and Cloudflare (10,000 neurons/day) match the providers' docs; unchanged.

Suggested commit message: `Add Gemini 3.5 Flash-Lite (+~500 free calls/day) to fast, smart, long and json lanes`
