import { useEffect, useState } from "react";
import { Link, Outlet, useParams } from "react-router-dom";
import { INDEX_FILE } from "../model/project";
import { useLibrary } from "../storage/library";
import { useProject } from "../storage/projectStore";

/**
 * Opens one presentation folder of the project for the slide screens (Phase 49). They read and write slides through `useLibrary`, so
 * this points it at the folder named in the address, and lets go of it on the way out so the old flat library can load again.
 */
export function ScopeGate() {
  const { section = "", presentation = "" } = useParams();
  const scope = `${section}/${presentation}`;
  const attached = useLibrary((l) => l.scope);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let dead = false;
    setProblem(null);
    void (async () => {
      const repo = await useProject.getState().ready();
      if (dead) return;
      if (!repo) return setProblem("The project folder is not connected.");
      try {
        const dir = await repo.presentationHandle(section, presentation);
        if (!dead) await useLibrary.getState().attachDir(dir as never, scope, [INDEX_FILE]);
      } catch (e) {
        if (!dead) setProblem(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { dead = true; };
  }, [section, presentation, scope]);
  useEffect(() => () => useLibrary.getState().detach(), []);

  if (problem) {
    return (
      <div className="page">
        <div className="notice" role="alert">{problem} <Link to="/project">Go to the project</Link> to choose or reconnect it.</div>
      </div>
    );
  }
  if (attached !== scope) return <div className="page">Opening the presentation…</div>;
  return <Outlet />;
}
