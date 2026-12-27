// The app code `dp.mjs` needs, gathered so a bundler can include it. `dp.mjs` reads it from `globalThis.__DP_MODULES__`.
import * as presentation from "../../src/model/presentation";
import * as template from "../../src/model/template";
import * as extend from "../../src/model/extend";
import * as project from "../../src/model/project";
import * as images from "../../src/model/images";
import * as miniYaml from "../../src/model/miniYaml";
import * as effects from "../../src/model/effects";
import * as kit from "../../src/model/kit/index";
import * as story from "../../src/model/story";
import * as narration from "../../src/model/narration";
import * as palette from "../../src/model/palette/index";
import * as stripComments from "../../src/diagram/stripComments";

(globalThis as Record<string, unknown>).__DP_MODULES__ = {
  "model/presentation": presentation,
  "model/template": template,
  "model/extend": extend,
  "model/project": project,
  "model/images": images,
  "model/miniYaml": miniYaml,
  "model/effects": effects,
  "model/kit/index": kit,
  "model/palette/index": palette,
  "model/narration": narration,
  "model/story": story,
  "diagram/stripComments": stripComments,
};
