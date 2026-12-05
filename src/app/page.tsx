import { lanes } from "@/core/registry";

export default function Home() {
  return (
    <main className="panel home">
      <h1>Inference Switchboard</h1>
      <p className="muted">One AI endpoint for all my apps. Free providers, automatic fallback, quota tracking, weekly check report.</p>

      <section>
        <h2>Lanes</h2>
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
      </section>

      <section>
        <h2>Use it from an app (server code)</h2>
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

      <p className="muted small">
        Usage panel: <a href="/dashboard">/dashboard</a>
      </p>
    </main>
  );
}
