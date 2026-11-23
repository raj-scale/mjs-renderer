import fs from "node:fs";
import { buildIndex, type DbInfo } from "../src/diagram/elements";
import { emptyMeta, type Meta } from "../src/model/presentation";

export function loadFixture(name: string) {
  const host = document.createElement("div");
  host.innerHTML = fs.readFileSync(`tests/fixtures/${name}.svg`, "utf8");
  const svg = host.querySelector("svg") as unknown as SVGElement;
  const db: DbInfo = JSON.parse(fs.readFileSync(`tests/fixtures/${name}.db.json`, "utf8"));
  return { svg, index: buildIndex(svg, "fx", db), source: fs.readFileSync(`tests/fixtures/${name}.mmd`, "utf8") };
}

/** The 8 groups annotated in Thoughts.md, in first-appearance order: 1,2,5,3,4,7,6,8. */
export function sampleMeta(): Meta {
  const g = (id: string, elements: string[]) => ({ id, name: `group-${id}`, notes: `notes ${id}`, elements });
  return {
    ...emptyMeta(),
    groups: [
      g("1", ["n:A", "n:B", "e:L_A_B_0"]),
      g("2", ["n:C", "e:L_B_C_0"]),
      g("5", ["n:D", "n:F", "e:L_C_D_0", "e:L_D_F_0"]),
      g("3", ["n:E", "e:L_C_E_0"]),
      g("4", ["e:L_E_B_0"]),
      g("7", ["n:G", "e:L_F_G_0"]),
      g("6", ["n:H", "e:L_F_H_0", "e:L_H_E_0"]),
      g("8", ["n:I", "e:L_G_I_0"]),
    ],
  };
}
