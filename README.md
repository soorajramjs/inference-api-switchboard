<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg">
    <img src="docs/assets/banner-light.svg" alt="Inference Switchboard: one endpoint for every free AI model" width="100%">
  </picture>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2f8a3c?style=flat-square" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Next.js-16-1b1a17?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16">
  <img src="https://img.shields.io/badge/runs%20on-Vercel%20Hobby-1b1a17?style=flat-square&logo=vercel&logoColor=white" alt="Runs on Vercel Hobby">
  <img src="https://img.shields.io/badge/AI%20spend-%E2%82%B90-2f8a3c?style=flat-square" alt="AI spend: zero">
</p>

<p align="center">
  <b>Your own personal inference platform, built entirely on free tiers.</b><br>
  One free key per provider, one endpoint for every app. If one provider is busy, the next one answers.
</p>

<p align="center">
  <a href="#how-it-works">How it works</a> ·
  <a href="#plug-it-into-an-app">Plug it into an app</a> ·
  <a href="#run-your-own">Run your own</a> ·
  <a href="docs/setup.md">Setup guide</a>
</p>

<br>

## What is this

I build a lot of small apps, and most of them need a little AI: a caption, a rewrite, a bit of JSON. Each one used to carry its own keys, hit its own rate limits, and break quietly when a free model was retired.

The switchboard sits in the middle. Every app talks to one endpoint. Behind it, the switchboard decides which free provider answers: **Groq, Google AI Studio, Cloudflare Workers AI or OpenRouter**. It checks quotas *before* calling, skips anything busy or broken, tracks usage per project, and emails me when something needs attention.

## Why open source

The useful part isn't my keys, which never leave my machine and my Vercel settings.

It's the structure, and the list of free models and their limits, which changes every few months.

Fork it, add your own free keys, and you have your own inference platform in an afternoon.

## Caveats

- **Free tiers shrink.** Cerebras and GitHub Models ended theirs in 2026, and Gemini Flash dropped to about 20 calls a day. Expect `providers.json` to change a few times a year; the weekly report tells you when.
- **One account per provider.** Limits are per account. Stacking accounts to multiply quota breaks provider terms and gets them banned together.
- **It's a hobby engine, not an SLA.** Roughly 2,000–3,500 AI calls a day and 60–80 a minute across providers. Plenty for side projects, not for a big launch.
- **Vercel Hobby is for non-commercial use.** If an app starts making money, move the switchboard to a paid plan.

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/how-it-works-dark.svg">
    <img src="docs/assets/how-it-works-light.svg" alt="Apps call the switchboard, which picks a free provider with room" width="100%">
  </picture>
</p>

Apps never name a model. They ask for a **lane**, and each lane has its own fallback order:

| Lane | For | Tries first |
|---|---|---|
| `fast` | captions, labels, one-liners | Groq gpt-oss-20b, Cloudflare Llama 70B |
| `smart` | writing, reasoning | Groq gpt-oss-120b and Qwen, then Gemini |
| `long` | documents, transcripts | Gemini Flash-Lite (1M-token context) |
| `json` | structured answers | Strong models; broken JSON moves to the next one |

Within a tier, the load rotates, so no single free allowance drains first.

## What you get

| | |
|---|---|
| **Fallback that thinks ahead** | Counts calls and tokens per minute, hour and day against each free limit, and skips a provider *before* it fails |
| **Answer checks** | An empty reply, or broken JSON on the `json` lane, quietly moves to the next provider |
| **Self-healing** | A rejected key, retired model or failing provider is paused automatically; other providers cover |
| **Urgent emails** | Key rejected, model retired, 10 failures in a row, or a lane running dry. At most one email per issue every 6 hours |
| **Saturday API Check Report** | Usage per model and per app, a live test of every key and model, and quota pressure, every week at 8:00 AM IST |
| **Per-project dashboard** | Calls, tokens and "busy" counts per app for today, 7 and 30 days, plus which providers answered |
| **Per-app keys and caps** | Every app gets its own key and an optional daily cap, plus a per-visitor rate limit |
| **Answer cache** | Identical questions can reuse an answer for as long as you choose |
| **Light on storage** | 2 Upstash commands per call, so the free 500K a month covers about 8,000 calls a day |
| **Zero spend by design** | Free tiers only, no card anywhere. At worst a limit runs out and the next provider answers |

## Plug it into an app

An app gets two settings, `SWITCHBOARD_URL` and `SWITCHBOARD_KEY`, and calls it from server code with the standard OpenAI library:

```ts
import OpenAI from "openai";

const ai = new OpenAI({ baseURL: process.env.SWITCHBOARD_URL, apiKey: process.env.SWITCHBOARD_KEY });

const reply = await ai.chat.completions.create({
  model: "smart",
  messages: [{ role: "user", content: "Write 3 headlines for a filter coffee brand" }],
});
```

If every provider is full, it returns HTTP **503**, and the app shows its own friendly "busy" message.

## Run your own

You need Node 22+, free accounts on the providers above, plus Upstash and Resend. No credit card anywhere.

```bash
git clone <this-repo> inference-switchboard
cd inference-switchboard
npm install && npm run check
```

The [setup guide](docs/setup.md) walks through keys, testing and deploying to Vercel. It takes about 30 minutes.

## Files that matter

| File | What it holds |
|---|---|
| [`providers.json`](providers.json) | Providers, models, free limits, lanes, alert thresholds. The file you edit |
| [`keys.example.env`](keys.example.env) | Template for your private keys file (kept outside the repo) |
| `src/core/` | Routing, quotas, health checks, alerts, reports |
| `scripts/` | `check`, `try`, `new-app-key`, `sync-keys`, `notify` |

## Try this as well

**[GPU Switchboard](https://github.com/soorajramjs/gpu-switchboard)**: a graphics card for people who don't have one. Hand over heavy jobs (sorting thousands of rows, search by meaning, transcripts, images), close the laptop, collect the results. Free GPU hours on your own account, no card.

## License

MIT. Use it, fork it, build your own.
