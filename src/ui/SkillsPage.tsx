import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { STARTER_PROMPT, type FileState } from "../model/skillsInstall";
import { useProject } from "../storage/projectStore";
import { fetchManifest, inspectInstall, runInstall, type InstallResult, type InstallState } from "../storage/skillsInstaller";
import { ThemeToggle } from "./ThemeToggle";

const STATE_TEXT: Record<FileState, string> = {
  new: "will be added",
  current: "up to date",
  update: "will be updated",
  edited: "you changed it, kept",
  foreign: "your own file, never touched",
};

const skillOf = (path: string) => /^\.claude\/skills\/([^/]+)\//.exec(path)?.[1] ?? null;

/**
 * AI skills (Phase 55): instructions and a command line that let an AI agent (Claude Code first) build presentations in this project. The
 * page installs them into the project folder, under `.claude/`, and updates them later without touching files the user changed.
 */
export function SkillsPage() {
  const { phase, rootName, repo, init } = useProject();
  const [state, setState] = useState<InstallState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<InstallResult | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => { void init(); }, [init]);
  const load = useCallback(async () => {
    if (!repo) return;
    try { setState(await inspectInstall(repo.rootDir, await fetchManifest())); setError(null); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, [repo]);
  useEffect(() => { void load(); }, [load]);

  const act = async () => {
    if (!repo || !state) return;
    setBusy(true);
    try { setResult(await runInstall(repo.rootDir, state, { overwriteEdited: overwrite })); setError(null); await load(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(STARTER_PROMPT); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* the text is on screen to select */ } };

  const plan = state?.plan;
  const edited = plan?.items.filter((i) => i.state === "edited") ?? [];
  const skills = state?.manifest.skills ?? [];
  const label = plan?.status === "none" ? "Install into this project" : "Update";
  const nothingToDo = plan ? (overwrite ? plan.writableWithEdits : plan.writable).length === 0 : true;

  let main;
  if (phase === "loading") main = <div>Loading…</div>;
  else if (phase !== "ready") main = <div className="notice">Open a project first. <Link to="/project">Go to the project screen</Link></div>;
  else main = (
    <div className="skills-page" data-testid="skills-page">
      <h2>AI skills</h2>
      <p>Let an AI agent build presentations for you in <strong>{rootName}</strong>. The skills tell it how this app works: which templates and pictures to use, how to write the steps and narration, how to build flowcharts, and how to check its work. You describe the talk; the agent writes the files; you open the project here and present.</p>

      {error && <div className="error" role="alert">{error}</div>}
      {plan && (
        <section className="skills-status" data-testid="skills-status">
          <h3>{plan.status === "none" ? "Not installed in this project" : plan.status === "current" ? "Installed and up to date" : "An update is available"}</h3>
          <p className="hint">
            {plan.installedVersion ? <>Installed version <code>{plan.installedVersion}</code>. </> : null}This app has version <code>{plan.version}</code>. They are written to <code>.claude/skills</code> and <code>.claude/tools</code> inside the project folder, and a short note is added to <code>AGENTS.md</code>.
          </p>
          {edited.length > 0 && <p className="hint" data-testid="skills-edited">You changed {edited.length === 1 ? "one file" : `${edited.length} files`}, so {edited.length === 1 ? "it is" : "they are"} kept as you left {edited.length === 1 ? "it" : "them"}: {edited.map((i) => i.path).join(", ")}.</p>}
          <div className="row">
            <button className="primary" disabled={busy || nothingToDo} onClick={() => void act()} data-testid="skills-install">{busy ? "Working…" : label}</button>
            {edited.length > 0 && <label><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} /> Also replace {edited.length === 1 ? "the file" : `the ${edited.length} files`} I changed</label>}
          </div>
          {result && (
            <p className="hint" role="status" data-testid="skills-result">
              Wrote {result.written.length} file{result.written.length === 1 ? "" : "s"}.{result.kept.length > 0 && <> Left alone: {result.kept.map((k) => `${k.path} (${k.why === "edited" ? "you changed it" : "not ours"})`).join(", ")}.</>}
            </p>
          )}
        </section>
      )}

      <h3>Use it</h3>
      <ol>
        <li>Open a terminal in the project folder and start your agent there (for Claude Code: <code>claude</code>). It finds the skills in <code>.claude/skills</code> by itself; other agents are pointed to them by <code>AGENTS.md</code>.</li>
        <li>Ask for the talk. A starting point:
          <pre className="skills-prompt" data-testid="skills-prompt">{STARTER_PROMPT}</pre>
          <button onClick={() => void copy()}>{copied ? "Copied" : "Copy the prompt"}</button>
        </li>
        <li>When it is done, come back to <Link to="/project">the project</Link> and open the new presentation.</li>
      </ol>

      <h3>What you need</h3>
      <ul>
        <li><strong>Node 20 or later</strong>, for the command line the agent uses (<code>node .claude/tools/dp.mjs</code>).</li>
        <li><strong>Playwright with Chromium</strong>, optional, for flowchart slides and SVG icons. Install it once in the project folder: <code>npm i -D playwright &amp;&amp; npx playwright install chromium</code>. Without it everything else works, and a check that needs it says so.</li>
        <li>Templates and images from this project (<Link to="/templates">Templates</Link>, <Link to="/images">Images</Link>): the agent only uses what is there.</li>
      </ul>

      {plan && (
        <details className="skills-files">
          <summary>{skills.length} skills and the tool ({plan.items.length} files)</summary>
          <ul data-testid="skills-files">
            {plan.items.map((i) => <li key={i.path}><code>{i.path}</code> <span className="hint">{skillOf(i.path) ? "" : "· "}{STATE_TEXT[i.state]}</span></li>)}
          </ul>
        </details>
      )}
    </div>
  );

  return (
    <div className="proj">
      <header className="proj-bar">
        <Link to="/project" className="proj-title">Diagram Player</Link>
        <span className="proj-root" title="The project folder">{rootName || "AI skills"}</span>
        <Link to="/project" className="proj-link">← Project</Link>
        <span className="proj-spacer" />
        <ThemeToggle />
      </header>
      <main className="proj-main" style={{ gridColumn: "1 / -1" }}>{main}</main>
    </div>
  );
}
