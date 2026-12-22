import { lanes, models, providers, poolOf } from "@/core/registry";
import PatchPanel from "./PatchPanel";

// Sister project. Swap in its live address once it's deployed.
const GPU_SWITCHBOARD_URL = "https://gpu-switchboard.vercel.app";
const REPO_URL = "https://github.com/soorajramjs/inference-api-switchboard";
const TOKENS_PER_CALL = 1000; // rough average, used only for the headline token figure

/** Free calls a day, counted from providers.json. Models that share a quota pool count once. */
function freeAllowance() {
  const pools = new Map<string, number>();
  for (const m of models) {
    if (!m.limits.rpd) continue;
    const p = poolOf(m);
    pools.set(p, Math.max(pools.get(p) ?? 0, m.limits.rpd));
  }
  const calls = [...pools.values()].reduce((a, b) => a + b, 0);
  const uncapped = providers.filter((p) => !models.some((m) => m.provider === p.id && m.limits.rpd));
  return { calls, uncapped };
}

const round = (n: number, to: number) => Math.round(n / to) * to;

export default function Home() {
  const { calls, uncapped } = freeAllowance();
  const tokensM = (calls * TOKENS_PER_CALL) / 1_000_000;
  const shortNames = providers.map((p) => p.name.replace(/ \(.*\)$/, "").replace("Google AI Studio", "Google").replace("Cloudflare Workers AI", "Cloudflare").replace("NVIDIA NIM", "NVIDIA"));

  return (
    <div className="lp">
      <nav className="lp-nav">
        <span><b>Inference Switchboard</b> <span className="muted">by Sooraj Ram</span></span>
        <span>
          <a href={REPO_URL}>GitHub</a>
          <a href="/dashboard">Usage panel</a>
        </span>
      </nav>

      <header className="lp-hero panel">
        <div>
          <h1 className="lp-h1">Free AI for every app you build.</h1>
          <p className="lp-lede">
            One endpoint in front of every free AI provider. When one is busy or out of quota, the next one answers.
            Your apps never notice.
          </p>
          <div className="lp-board">
            <div><span>~{round(calls, 100).toLocaleString("en-IN")}</span><small>free AI calls a day</small></div>
            <div><span>~{tokensM.toFixed(0)}M</span><small>tokens a day*</small></div>
            <div><span>{providers.length}</span><small>free providers, {models.length} models</small></div>
            <div><span>₹0</span><small>spend, no card anywhere</small></div>
          </div>
        </div>
        <PatchPanel names={shortNames} />
      </header>

      <section className="lp-why">
        <div>
          <h2>On their own, free tiers are tiny</h2>
          <p>A single free model gives you somewhere between 20 and 1,000 calls a day. Wired together, they add up to an AI budget a side project never outgrows.</p>
        </div>
        <div>
          <h2>Free models come and go</h2>
          <p>Providers retire models and shrink limits every few months. The switchboard notices a broken key or a retired model, pauses it, and keeps answering from the rest.</p>
        </div>
        <div>
          <h2>One key per app, not ten</h2>
          <p>Apps carry one switchboard key. The provider keys live in one place, with a daily cap and usage numbers for every app.</p>
        </div>
      </section>

      <section className="panel lp-use">
        <h2>Apps ask for a lane, never a model</h2>
        <table>
          <tbody>
            {Object.entries(lanes).map(([id, l]) => (
              <tr key={id}>
                <td className="mono"><b>{id}</b></td>
                <td>{l.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <pre>{`import OpenAI from "openai";

const ai = new OpenAI({
  baseURL: process.env.SWITCHBOARD_URL, // https://<switchboard>/v1
  apiKey: process.env.SWITCHBOARD_KEY,  // this app's key
});

const reply = await ai.chat.completions.create({
  model: "smart",
  messages: [{ role: "user", content: "Write 3 headlines for ..." }],
});`}</pre>
      </section>

      <section className="lp-family">
        <a href={GPU_SWITCHBOARD_URL} className="panel">
          <small className="muted">Try this as well</small>
          <b>GPU Switchboard</b>
          <span>A graphics card for people who don't have one. Hand over heavy jobs, close the laptop, collect the results.</span>
        </a>
        <div className="panel here">
          <small className="muted">You're here</small>
          <b>Inference Switchboard</b>
          <span>Free AI text for your apps, from every free provider at once.</span>
        </div>
      </section>

      <p className="lp-foot muted small">
        * Counted from the free daily limits in providers.json, where models that share a quota count once
        {uncapped.length > 0 && <>, not counting {uncapped.map((p) => p.name).join(" and ")}, which publish no daily cap</>}.
        Tokens assume about {TOKENS_PER_CALL.toLocaleString("en-IN")} per call. Free limits change often.
      </p>
    </div>
  );
}
