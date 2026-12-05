import { cookies } from "next/headers";
import { DASH_COOKIE, dashToken } from "@/core/dashboard-auth";
import { lanes, registryVersion } from "@/core/registry";
import { laneOutages, modelStats, ProjectStats, projectStats, recentEvents } from "@/core/stats";
import { storeMode } from "@/core/store";

export const metadata = { title: "Switchboard · Usage" };

function Meter({ used, limit }: { used: number; limit?: number }) {
  if (!limit) return <span className="muted">{used.toLocaleString("en-IN")} · no cap</span>;
  const share = Math.min(used / limit, 1);
  const lit = Math.round(share * 20);
  const tone = share >= 0.9 ? "red" : share >= 0.6 ? "amber" : "green";
  return (
    <span className="meter" title={`${used} of ${limit}`}>
      <span className="cells">
        {Array.from({ length: 20 }, (_, i) => (
          <i key={i} className={i < lit ? tone : ""} />
        ))}
      </span>
      <span className="num">
        {used.toLocaleString("en-IN")}/{limit.toLocaleString("en-IN")}
      </span>
    </span>
  );
}

const fmt = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 10_000 ? `${Math.round(n / 1000)}K` : n.toLocaleString("en-IN");

function ago(t: number | null) {
  if (!t) return "never";
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
}

function Project({ p }: { p: ProjectStats }) {
  const days = [...p.daily].reverse(); // oldest first, left to right
  const peak = Math.max(1, ...days.map((d) => d.req));
  return (
    <article className="project">
      <header>
        <b>{p.name}</b>
        <span className="muted small">last call {ago(p.lastUsed)}{p.dailyCap ? ` · cap ${p.dailyCap}/day` : ""}</span>
      </header>
      <table className="figs">
        <thead>
          <tr><th /><th>Today</th><th>7 days</th><th>30 days</th></tr>
        </thead>
        <tbody>
          <tr><td>Calls</td><td className="mono">{fmt(p.req.today)}</td><td className="mono">{fmt(p.req.week)}</td><td className="mono">{fmt(p.req.month)}</td></tr>
          <tr><td>Tokens</td><td className="mono">{fmt(p.tok.today)}</td><td className="mono">{fmt(p.tok.week)}</td><td className="mono">{fmt(p.tok.month)}</td></tr>
          <tr><td>Busy</td><td className={`mono ${p.busy.today ? "warn" : ""}`}>{p.busy.today}</td><td className="mono">{p.busy.week}</td><td className="mono">{p.busy.month}</td></tr>
        </tbody>
      </table>
      <div className="spark" title="Calls per day, last 30 days">
        {days.map((d) => (
          <i key={d.day} style={{ height: `${Math.max(2, (d.req / peak) * 100)}%` }} title={`${d.day}: ${d.req} calls`} />
        ))}
      </div>
      <p className="muted small">
        {p.byProvider.length ? `Answered by: ${p.byProvider.map((x) => `${x.name} ${x.req}`).join(" · ")}` : "No answers yet"}
      </p>
    </article>
  );
}

const ist = (t: number) =>
  new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ wrong?: string }> }) {
  const token = dashToken();
  if (!token)
    return (
      <main className="panel narrow">
        <h1>Inference Switchboard</h1>
        <p>Set <code>DASHBOARD_PASSWORD</code> in your keys to open the usage page.</p>
      </main>
    );

  const jar = await cookies();
  if (jar.get(DASH_COOKIE)?.value !== token) {
    const { wrong } = await searchParams;
    return (
      <main className="panel narrow">
        <h1>Inference Switchboard</h1>
        <form method="post" action="/dashboard/login" className="login">
          <label htmlFor="pw">Password</label>
          <input id="pw" name="password" type="password" autoFocus required />
          <button type="submit">Open panel</button>
          {wrong && <p className="warn">Wrong password.</p>}
        </form>
      </main>
    );
  }

  const [stats, projects, outages, events] = await Promise.all([modelStats(7), projectStats(), laneOutages(7), recentEvents(60)]);
  const live = stats.filter((s) => s.configured);
  const off = stats.filter((s) => !s.configured);
  const todayAll = live.reduce((a, s) => a + s.todayReq, 0);

  return (
    <main className="panel">
      <header className="top">
        <div>
          <h1>Inference Switchboard</h1>
          <p className="muted">
            Registry {registryVersion} · store: {storeMode()} · day resets 5:30 AM IST
          </p>
        </div>
        <div className="big">
          <span>{todayAll.toLocaleString("en-IN")}</span>
          <small>answered today</small>
        </div>
      </header>

      <section>
        <h2>Projects</h2>
        {projects.length === 0 ? (
          <p className="muted">No projects yet. Run <code>npm run new-app-key -- &lt;name&gt;</code>.</p>
        ) : (
          <div className="projects">
            {projects.map((p) => (
              <Project key={p.name} p={p} />
            ))}
          </div>
        )}
      </section>

      <section>
        <h2>Lines</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th />
                <th>Provider · model</th>
                <th>Calls today (vs daily limit)</th>
                <th>Tokens today</th>
                <th>7 days</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {live.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span className={`lamp ${s.paused ? "amber" : s.weekFail > s.weekReq && s.weekFail > 5 ? "red" : "green"}`} />
                  </td>
                  <td>
                    <b>{s.providerName}</b>
                    <div className="muted mono">{s.model}</div>
                  </td>
                  <td>
                    <Meter used={s.poolTodayReq} limit={s.limits.rpd} />
                    {s.pool !== s.id && <div className="muted small">shared pool: {s.pool}</div>}
                  </td>
                  <td>
                    <Meter used={s.poolTodayTok} limit={s.limits.tpd} />
                  </td>
                  <td className="mono">
                    {s.weekReq} ok · {s.weekFail} failed
                  </td>
                  <td>
                    {s.paused ? <span className="tag amber">paused: {s.paused}</span> : <span className="tag">ready</span>}
                    {!s.verified && <span className="tag dim">unverified</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {off.length > 0 && (
          <p className="muted small">
            No key yet: {[...new Set(off.map((s) => s.providerName))].join(", ")}
          </p>
        )}
      </section>

      <div>
        <section>
          <h2>Lanes</h2>
          <table>
            <thead>
              <tr><th>Lane</th><th>Ran dry today</th><th>7 days</th></tr>
            </thead>
            <tbody>
              {outages.map((o) => (
                <tr key={o.lane}>
                  <td>
                    <b>{o.lane}</b>
                    <div className="muted small">{lanes[o.lane].description}</div>
                  </td>
                  <td className="mono">{o.today}</td>
                  <td className="mono">{o.week}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <section>
        <h2>Recent calls</h2>
        <ol className="log">
          {events.length === 0 && <li className="muted">Nothing yet.</li>}
          {events.map((e, i) => (
            <li key={i}>
              <span className={`lamp small ${e.ok ? "green" : "red"}`} />
              <span className="mono when">{ist(e.t)}</span>
              <span className="mono">{e.app}</span>
              <span className="mono">{e.lane}</span>
              <span>{e.ok ? (e.kind === "cache" ? "cache hit" : e.model) : e.kind}</span>
              {e.ms !== undefined && <span className="muted mono">{(e.ms / 1000).toFixed(1)}s</span>}
              {e.detail && <span className="muted small detail">{e.detail}</span>}
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
