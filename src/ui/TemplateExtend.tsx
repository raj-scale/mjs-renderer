import { useEffect, useState } from "react";
import { useProject } from "../storage/projectStore";
import { extensionsOf, type Template } from "../model/template";
import { roomFor, whyNot } from "../model/extend";
import type { Meta } from "../model/presentation";
import { RibbonButton, RibbonGroup } from "./Ribbon";
import { useSetup } from "./useSetup";

/** The template a slide was made from (Phase 51), read from the project's `templates/` folder; null when the slide has none, or the template is gone. */
export function useSlideTemplate(name: string | undefined): Template | null {
  const [found, setFound] = useState<{ name: string; template: Template | null } | null>(null);
  useEffect(() => {
    if (!name) return;
    let dead = false;
    void useProject.getState().ready().then((repo) => repo?.readTemplate(name)).then(
      (t) => { if (!dead) setFound({ name, template: t ?? null }); },
      () => { if (!dead) setFound({ name, template: null }); },
    );
    return () => { dead = true; };
  }, [name]);
  return name && found?.name === name ? found.template : null;
}

/**
 * One button for each thing the slide's template can add (Phase 51): "Add a stage" and so on. The new part is copied from the last one, the others
 * make room for it, and it joins the animation flow as a step of its own.
 */
export function TemplateExtendGroup({ meta }: { meta: Meta }) {
  const template = useSlideTemplate(meta.template?.name);
  const extend = useSetup((s) => s.extendTemplate);
  const [problem, setProblem] = useState<string | null>(null);
  const list = template ? extensionsOf(template) : [];
  if (list.length === 0) return null;
  return (
    <RibbonGroup label="From the template">
      {list.map(([id, ext]) => {
        const room = roomFor(meta, id, ext);
        const why = whyNot(meta, id, ext);
        return (
          <RibbonButton
            key={id}
            icon="newGroup"
            label={ext.label}
            testId={`extend-${id}`}
            disabled={!!why}
            title={why ?? `Adds one more as a step of its own (room for ${room} more)`}
            onClick={() => setProblem(extend(id, ext))}
          />
        );
      })}
      {problem && <span className="error" role="alert">{problem}</span>}
    </RibbonGroup>
  );
}
