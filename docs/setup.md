# Setup guide

Everything you need to run your own switchboard: free keys, local test, deploy, day-to-day.

## 1. Get free keys

One account per provider. None of these need a credit card. **Never add one**: with no card on file, nothing can ever be charged.

| Service | Get the key | What it's for |
|---|---|---|
| Groq | [console.groq.com/keys](https://console.groq.com/keys) | Fastest answers; 3 models with separate allowances |
| Google AI Studio | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) | Long inputs; each Gemini/Gemma model has its own daily allowance. Keep billing **off** |
| Cloudflare Workers AI | [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens) | "Workers AI" token template, plus your account ID |
| OpenRouter | [openrouter.ai/keys](https://openrouter.ai/keys) | Last resort, `:free` models only. Don't buy credits |
| NVIDIA NIM *(optional)* | [build.nvidia.com](https://build.nvidia.com) | Extra per-minute headroom |
| Upstash Redis | [console.upstash.com](https://console.upstash.com) | Counters, pauses, cache. Free plan, Regional database |
| Resend | [resend.com/api-keys](https://resend.com/api-keys) | Alert emails and the Saturday report. "Sending access" key |

## 2. Keep the keys outside the repo

Copy `keys.example.env` to a private folder, e.g. `D:\inference-switchboard-private\keys.env`, and fill it in.

Then create `.env.local` in this folder (it is git-ignored) with one line:

```
KEYS_FILE=D:\inference-switchboard-private\keys.env
```

Providers you leave empty are skipped automatically.

## 3. Test locally

```bash
npm install
npm run check                 # pings every key and model; --list shows what each provider offers
npm run new-app-key -- test   # creates an app key and adds it to your private file
npm run dev
npm run try -- smart "Say hi in Tamil"
```

## 4. Deploy to Vercel

1. Push this folder to GitHub (GitHub Desktop: *Add local repository → Publish*).
2. On [vercel.com/new](https://vercel.com/new), import the repo and deploy. Under *Settings → Functions*, pick the region closest to your Upstash database.
3. Copy your keys into Vercel, once:

```bash
npx vercel login
npx vercel link
npm run sync-keys
npx vercel --prod
```

From then on, every push to GitHub redeploys automatically.

## Day-to-day

| Task | How |
|---|---|
| Add a new app | `npm run new-app-key -- my-app [daily-cap]`, then `npm run sync-keys` and redeploy |
| Change or rotate a key | Edit your private `keys.env`, then `npm run sync-keys` and redeploy |
| A model was retired | Fix its `model` in `providers.json` (`npm run check -- --list` shows current ids), push |
| See the weekly report now | Open `/api/cron/weekly-report?dry=1&secret=<CRON_SECRET>` |
| Send yourself a note | `npm run notify -- "Topic" "Message"` |

## Settings worth knowing

| Variable | Meaning |
|---|---|
| `APP_KEYS` | `name:key[:dailyCap]`, comma separated. One entry per app |
| `ALERT_TO` | Where emails go. Resend's test sender only delivers to your own Resend email |
| `ALERT_SUBJECT` | Optional fixed subject for every email (handy for auto-forward rules) |
| `DASHBOARD_PASSWORD` | Password for `/dashboard` |
| `CRON_SECRET` | Vercel Cron sends it to the weekly report; keep it random |

Lanes, model order, free limits and alert thresholds live in [`providers.json`](../providers.json).
