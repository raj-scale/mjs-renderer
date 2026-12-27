import { emptyMeta, emptySvgMeta, type SourceKind } from "../model/presentation";
import { isStyleName } from "../model/style/resolve";
import { STYLES_FOLDER, styleFileName, styleNameOf, validateStyleName, type StyleFile } from "../model/style/library";
import { DEFAULT_TITLE_TEMPLATES, DEFAULT_WALKTHROUGH_TEMPLATES } from "../model/kit/frame";
import { folderName, INDEX_FILE, normalizeTags, parseTagsInput, PRESENTATION_FILE, type PresentationMeta, type SearchEntry, parseProjectYaml, PROJECT_FILE, serializeProjectYaml, type ProjectMeta, parseFolder, parseIndex, parseSectionMd, pad, reconcileOrder, serializeIndex, serializeSectionMd, slugOf, sortNumbered, titleOf, validateNumber, validateTitle, nextNumber, type SectionMeta } from "../model/project";
import { animatedSteps, emptyTemplate, extensionsOf, parseTemplate, serializeTemplate, templateAssets, templateFolderName, templateSvg, templateToMeta, TEMPLATE_FILE, TEMPLATES_FOLDER, type Template } from "../model/template";
export const TEMPLATE_THUMBNAIL = "thumbnail.png";
import { newStory, parseStory, serializeStory, storyFile, storyNameOf, validateStory, type Story } from "../model/story";
import { checkAsset, mimeOf } from "./assets";
import { FsRepository, type DirLike } from "./fsRepository";
import { LibraryError, type LibraryEntry, type LibraryRepository } from "./repository";

/** The project on disk (Phase 49): sections and presentations are folders, a slide is what a presentation used to be. */

export const SECTION_FILE = "section.md";
export const STARTER_SLIDE = "flowchart TD\n    A([Start]) --> B[Step one]\n    B --> C([End])\n";

export interface SectionInfo {
  /** The folder's name, `NN-Section-Name`. */
  folder: string;
  nn: number;
  title: string;
  description: string;
  tags: string[];
  presentations: number;
}

export interface StoryInfo {
  /** The file's name without `.story.md`: also the name of the presentation folder built from it. */
  name: string;
  nn: number;
  title: string;
  /** The presentation folder of the same name exists. */
  presentation: boolean;
}

export interface PresentationInfo {
  folder: string;
  nn: number;
  title: string;
  description: string;
  tags: string[];
  slides: number;
}

export interface TemplateInfo {
  /** `name`, or `group/name` for a template in a group folder such as `EDv1`. */
  folder: string;
  /** The group folder it sits in, when it does. */
  group?: string;
  title: string;
  description: string;
  type: string;
  whenToUse: string[];
  tags: string[];
  elements: number;
  groups: number;
  /** What a slide made from it can add (Phase 51), empty when it is not extensible: the name, the button's label and how many can be added. */
  extensions: { id: string; label: string; room: number }[];
  /** How many of its steps have motion (Phase 53); 0 means a still template. */
  motionSteps: number;
  /** Why the template cannot be used, when it cannot. */
  problem?: string;
}

export interface SlideList {
  /** In presentation order. */
  entries: LibraryEntry[];
  names: string[];
}

async function readText(dir: DirLike, name: string): Promise<string | null> {
  try {
    return await (await (await dir.getFileHandle(name)).getFile()).text();
  } catch (e) {
    if (e instanceof DOMException && e.name === "NotFoundError") return null;
    throw e;
  }
}

async function writeText(dir: DirLike, name: string, text: string): Promise<void> {
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await w.write(text);
  await w.close();
}

async function subfolders(dir: DirLike): Promise<string[]> {
  const out: string[] = [];
  for await (const e of dir.values()) if (e.kind === "directory") out.push(e.name);
  return out;
}

export class ProjectRepository {
  constructor(private root: DirLike, private rootName = "") {}

  /** The project's root folder, for things that live beside the presentations and are not part of the model (the AI skills, Phase 55). */
  get rootDir(): DirLike {
    return this.root;
  }

  // ---- the project itself ----

  async readProject(): Promise<ProjectMeta & { exists: boolean }> {
    const text = await readText(this.root, PROJECT_FILE);
    return { ...parseProjectYaml(text, titleOf(this.rootName)), exists: text !== null };
  }

  async writeProject(meta: ProjectMeta): Promise<void> {
    const bad = validateTitle(meta.title);
    if (bad) throw new LibraryError("name-invalid", bad);
    const created = (await readText(this.root, PROJECT_FILE)) === null;
    await writeText(this.root, PROJECT_FILE, serializeProjectYaml(meta));
    if (created) await this.seedTitleTemplates();
  }

  /** Every presentation starts with a title slide (Phase 73) and may hold walkthrough slides (Phase 75), so a new project gets both templates. Existing folders are left alone. */
  async seedTitleTemplates(): Promise<void> {
    const root = (await this.templatesDir(true))!;
    const have = new Set((await subfolders(root)).map((n) => n.toLowerCase()));
    for (const [folder, tpl] of Object.entries({ ...DEFAULT_TITLE_TEMPLATES, ...DEFAULT_WALKTHROUGH_TEMPLATES })) {
      if (have.has(folder)) continue;
      await writeText(await root.getDirectoryHandle(folder, { create: true }), TEMPLATE_FILE, serializeTemplate(tpl));
    }
  }

  /** Folders in the project root that do not follow `NN-Name`, so the app leaves them out. */
  async otherFolders(): Promise<string[]> {
    return (await subfolders(this.root)).filter((n) => !parseFolder(n) && !n.startsWith(".") && n !== TEMPLATES_FOLDER && n !== STYLES_FOLDER).sort((a, b) => a.localeCompare(b));
  }

  // ---- diagram styles (Phase 50.6): styles/<name>.theme.json ----

  private async stylesDir(create = false): Promise<DirLike | null> {
    try {
      return await this.root.getDirectoryHandle(STYLES_FOLDER, { create });
    } catch (e) {
      if (!create && e instanceof DOMException && e.name === "NotFoundError") return null;
      throw e;
    }
  }

  /** Every `<name>.theme.json` in `styles/`, with its text, by name. Other files in the folder are left alone. */
  async readStyles(): Promise<StyleFile[]> {
    const dir = await this.stylesDir();
    if (!dir) return [];
    const out: StyleFile[] = [];
    for await (const e of dir.values()) {
      const name = e.kind === "file" ? styleNameOf(e.name) : null;
      if (name) out.push({ name, text: (await readText(dir, e.name)) ?? "" });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Makes a new style from `text`. Refuses a name that is taken, bundled or not valid. */
  async createStyle(name: string, text: string): Promise<string> {
    const clean = name.trim();
    const bad = validateStyleName(clean, (await this.readStyles()).map((f) => f.name));
    if (bad) throw new LibraryError(bad.includes("exists") ? "name-taken" : "name-invalid", bad);
    await writeText((await this.stylesDir(true))!, styleFileName(clean), text);
    return clean;
  }

  /** Replaces the text of an existing style. */
  async writeStyle(name: string, text: string): Promise<void> {
    const dir = await this.stylesDir();
    if (!dir || (await readText(dir, styleFileName(name))) === null) throw new LibraryError("not-found", `No style "${name}".`);
    await writeText(dir, styleFileName(name), text);
  }

  async deleteStyle(name: string): Promise<void> {
    try {
      await (await this.stylesDir())?.removeEntry(styleFileName(name));
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "NotFoundError")) throw e;
    }
  }

  // ---- templates (Phase 52) ----

  private async templatesDir(create = false): Promise<DirLike | null> {
    try {
      return await this.root.getDirectoryHandle(TEMPLATES_FOLDER, { create });
    } catch (e) {
      if (!create && e instanceof DOMException && e.name === "NotFoundError") return null;
      throw e;
    }
  }

  /**
   * A template's folder is `name`, or `group/name` when it sits in a group folder such as `EDv1` (one level). A bare `name` that is not at the top
   * is looked for inside the groups, so slides made before the template moved still find it.
   */
  private async templateParent(folder: string): Promise<{ parent: DirLike; name: string }> {
    const top = await this.templatesDir();
    if (!top) throw new LibraryError("not-found", `No template "${folder}".`);
    const [a, b, ...rest] = folder.split("/");
    if (b !== undefined && rest.length === 0 && a && b && !a.startsWith(".")) {
      try { return { parent: await top.getDirectoryHandle(a), name: b }; } catch { throw new LibraryError("not-found", `No template "${folder}".`); }
    }
    if (b === undefined) {
      try { await top.getDirectoryHandle(a); return { parent: top, name: a }; } catch { /* look in the groups */ }
      for (const g of await subfolders(top)) {
        if (g.startsWith(".")) continue;
        const gd = await top.getDirectoryHandle(g);
        try { await gd.getDirectoryHandle(a); return { parent: gd, name: a }; } catch { /* not here */ }
      }
    }
    throw new LibraryError("not-found", `No template "${folder}".`);
  }

  private async templateDir(folder: string): Promise<DirLike> {
    const { parent, name } = await this.templateParent(folder);
    return parent.getDirectoryHandle(name);
  }

  /** Every template folder, with what it says about itself. A template that cannot be read is listed with its problem, so it can be fixed or removed. */
  async listTemplates(): Promise<TemplateInfo[]> {
    const dir = await this.templatesDir();
    if (!dir) return [];
    const out: TemplateInfo[] = [];
    const one = async (folder: string, group?: string) => {
      try {
        const t = await this.readTemplate(folder);
        out.push({ folder, ...(group ? { group } : {}), title: t.title, description: t.description, type: t.type, whenToUse: t.whenToUse, tags: t.tags, elements: Object.keys(t.elements).length, groups: Object.keys(t.groups).length, extensions: extensionsOf(t).map(([id, x]) => ({ id, label: x.label, room: x.max - x.count })), motionSteps: animatedSteps(t) });
      } catch (e) {
        out.push({ folder, ...(group ? { group } : {}), title: titleOf(folder.split("/").pop()!), description: "", type: "", whenToUse: [], tags: [], elements: 0, groups: 0, extensions: [], motionSteps: 0, problem: e instanceof Error ? e.message : String(e) });
      }
    };
    for (const name of (await subfolders(dir)).filter((n) => !n.startsWith(".")).sort((a, b) => a.localeCompare(b))) {
      const d = await dir.getDirectoryHandle(name);
      const kids = (await readText(d, TEMPLATE_FILE)) === null ? (await subfolders(d)).filter((n) => !n.startsWith(".")).sort((a, b) => a.localeCompare(b)) : [];
      if (kids.length === 0) await one(name);
      else for (const k of kids) await one(`${name}/${k}`, name); // a folder with no template.yaml but with folders in it is a group
    }
    return out;
  }

  async readTemplate(folder: string): Promise<Template> {
    const text = await readText(await this.templateDir(folder), TEMPLATE_FILE);
    if (text === null) throw new LibraryError("not-found", `${folder}/${TEMPLATE_FILE} is missing.`);
    return parseTemplate(text, titleOf(folder));
  }

  /** `thumbnail.png` in the template's folder, with when it was written; null when there is none. */
  async readTemplateThumbnail(folder: string): Promise<{ blob: Blob; lastModified: number } | null> {
    try {
      const f = await (await (await this.templateDir(folder)).getFileHandle(TEMPLATE_THUMBNAIL)).getFile();
      return { blob: new Blob([await f.arrayBuffer()], { type: "image/png" }), lastModified: f.lastModified };
    } catch (e) {
      if (e instanceof LibraryError || (e instanceof DOMException && e.name === "NotFoundError")) return null;
      throw e;
    }
  }

  async writeTemplateThumbnail(folder: string, png: Uint8Array): Promise<void> {
    const w = await (await (await this.templateDir(folder)).getFileHandle(TEMPLATE_THUMBNAIL, { create: true })).createWritable();
    await w.write(png);
    await w.close();
  }

  /** When `template.yaml` was last written. */
  async templateModified(folder: string): Promise<number> {
    return (await (await (await this.templateDir(folder)).getFileHandle(TEMPLATE_FILE)).getFile()).lastModified;
  }

  async writeTemplate(folder: string, t: Template): Promise<void> {
    const bad = validateTitle(t.title);
    if (bad) throw new LibraryError("name-invalid", bad);
    await writeText(await this.templateDir(folder), TEMPLATE_FILE, serializeTemplate(t));
  }

  /** Makes `templates/<title as a folder name>/` with an empty template in it. Returns the folder's name. */
  async createTemplate(title: string, from?: Template): Promise<string> {
    const bad = validateTitle(title);
    if (bad) throw new LibraryError("name-invalid", bad);
    const folder = templateFolderName(title);
    if (!folder) throw new LibraryError("name-invalid", "Use letters or digits in the name.");
    const root = (await this.templatesDir(true))!;
    if ((await subfolders(root)).some((n) => n.toLowerCase() === folder)) throw new LibraryError("name-taken", `"${folder}" already exists.`);
    const dir = await root.getDirectoryHandle(folder, { create: true });
    await writeText(dir, TEMPLATE_FILE, serializeTemplate({ ...(from ?? emptyTemplate()), title: title.trim() }));
    return folder;
  }

  async deleteTemplate(folder: string): Promise<void> {
    try {
      const { parent, name } = await this.templateParent(folder);
      await parent.removeEntry(name, { recursive: true });
    } catch (e) {
      if (!(e instanceof LibraryError) && !(e instanceof DOMException && e.name === "NotFoundError")) throw e;
    }
  }

  async readTemplateAsset(folder: string, file: string): Promise<Blob> {
    const f = await (await (await this.templateDir(folder)).getFileHandle(file)).getFile();
    return new Blob([await f.arrayBuffer()], { type: mimeOf(file) });
  }

  /** Puts an image in the template's folder (replacing one of the same name). */
  async writeTemplateAsset(folder: string, file: string, bytes: Uint8Array): Promise<void> {
    const bad = checkAsset(file, bytes);
    if (bad) throw new LibraryError("asset-invalid", bad);
    const w = await (await (await this.templateDir(folder)).getFileHandle(file, { create: true })).createWritable();
    await w.write(bytes);
    await w.close();
  }

  /** Makes a slide from a template: an SVG with the template's background, its elements as props, and copies of its images. Put last in the order. */
  async createSlideFromTemplate(section: string, presentation: string, name: string, templateFolder: string): Promise<void> {
    const t = await this.readTemplate(templateFolder);
    const dir = await this.templateDir(templateFolder);
    const bytes = new Map<string, Uint8Array>();
    for (const a of templateAssets(t)) {
      try {
        bytes.set(a, new Uint8Array(await (await (await dir.getFileHandle(a)).getFile()).arrayBuffer()));
      } catch {
        throw new LibraryError("not-found", `The template's image "${a}" is missing from ${templateFolder}.`);
      }
    }
    const repo = await this.slideRepo(section, presentation);
    const before = (await this.slides(section, presentation)).names;
    await repo.create({ name, source: templateSvg(t), meta: { ...emptySvgMeta(), defaultRevealMode: "animated", ...templateToMeta(t), template: { name: templateFolder } } });
    for (const [file, data] of bytes) await repo.writeAsset(name, file, new Blob([data as BlobPart], { type: mimeOf(file) }));
    // the slide starts with the template's picture as its thumbnail, until it is edited
    const thumb = await this.readTemplateThumbnail(templateFolder);
    if (thumb) await this.writeThumbnail(section, presentation, name, new Uint8Array(await thumb.blob.arrayBuffer()));
    await this.writeOrder(section, presentation, [...before, name]);
  }

  // ---- sections ----

  async listSections(): Promise<SectionInfo[]> {
    const out: SectionInfo[] = [];
    for (const n of sortNumbered(await subfolders(this.root))) {
      const dir = await this.root.getDirectoryHandle(n.folder);
      const meta = parseSectionMd((await readText(dir, SECTION_FILE)) ?? "", titleOf(n.slug));
      out.push({ folder: n.folder, nn: n.nn, title: meta.title, description: meta.description, tags: meta.tags, presentations: sortNumbered(await subfolders(dir)).length });
    }
    return out;
  }

  /** The number the next section gets. */
  async nextSectionNumber(): Promise<number | null> {
    return nextNumber(sortNumbered(await subfolders(this.root)).map((n) => n.nn));
  }

  /** Throws `name-invalid` for a bad name or number, `name-taken` when the number or the folder exists. Returns the folder's name. */
  async createSection(title: string, nn?: number): Promise<string> {
    const bad = validateTitle(title);
    if (bad) throw new LibraryError("name-invalid", bad);
    const siblings = sortNumbered(await subfolders(this.root));
    const number = nn ?? nextNumber(siblings.map((n) => n.nn));
    if (number === null) throw new LibraryError("name-invalid", "All 99 section numbers are used.");
    const clash = validateNumber(number, siblings);
    if (clash) throw new LibraryError("name-taken", clash);
    const folder = folderName(number, title);
    if (siblings.some((s) => s.folder.toLowerCase() === folder.toLowerCase())) throw new LibraryError("name-taken", `"${folder}" already exists.`);
    const dir = await this.root.getDirectoryHandle(folder, { create: true });
    await writeText(dir, SECTION_FILE, serializeSectionMd({ title: title.trim(), description: "", notes: "", tags: [] }));
    return folder;
  }

  async readSection(folder: string): Promise<SectionMeta> {
    const dir = await this.sectionDir(folder);
    const n = parseFolder(folder);
    return parseSectionMd((await readText(dir, SECTION_FILE)) ?? "", titleOf(n?.slug ?? folder));
  }

  /** The folder's name and number never change here (a folder cannot be renamed through the browser's file API); the title is `section.md`'s. */
  async writeSection(folder: string, meta: SectionMeta): Promise<void> {
    const bad = validateTitle(meta.title);
    if (bad) throw new LibraryError("name-invalid", bad);
    await writeText(await this.sectionDir(folder), SECTION_FILE, serializeSectionMd(meta));
  }

  async deleteSection(folder: string): Promise<void> {
    try {
      await this.root.removeEntry(folder, { recursive: true });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "NotFoundError")) throw e;
    }
  }

  private async sectionDir(folder: string): Promise<DirLike> {
    try {
      return await this.root.getDirectoryHandle(folder);
    } catch {
      throw new LibraryError("not-found", `No section "${folder}".`);
    }
  }

  // ---- presentations ----

  async listPresentations(section: string): Promise<PresentationInfo[]> {
    const dir = await this.sectionDir(section);
    const out: PresentationInfo[] = [];
    for (const n of sortNumbered(await subfolders(dir))) {
      const names = await this.slideRepo(section, n.folder).then((r) => r.list());
      const meta = await this.readPresentation(section, n.folder);
      out.push({ folder: n.folder, nn: n.nn, title: meta.title, description: meta.description, tags: meta.tags, slides: names.length });
    }
    return out;
  }

  /** `presentation.yaml` in the presentation's folder (title falls back to the folder's words). */
  async readPresentation(section: string, folder: string): Promise<PresentationMeta> {
    const dir = await this.presentationDir(section, folder);
    return parseProjectYaml(await readText(dir, PRESENTATION_FILE), titleOf(parseFolder(folder)?.slug ?? folder));
  }

  async writePresentation(section: string, folder: string, meta: PresentationMeta): Promise<void> {
    const bad = validateTitle(meta.title);
    if (bad) throw new LibraryError("name-invalid", bad);
    await writeText(await this.presentationDir(section, folder), PRESENTATION_FILE, serializeProjectYaml(meta));
  }

  /** Sets a slide's own diagram style (`none` for plain Mermaid), or removes it so the slide follows the presentation. */
  async setSlideStyle(section: string, presentation: string, name: string, style: string | undefined): Promise<void> {
    if (style !== undefined && style !== "none" && !isStyleName(style)) throw new LibraryError("name-invalid", `"${style}" is not a valid style name.`);
    const repo = await this.slideRepo(section, presentation);
    const loaded = await repo.get(name);
    const { style: _old, ...rest } = loaded.presentation.meta;
    await repo.save({ ...loaded.presentation, meta: style === undefined ? rest : { ...rest, style } }, loaded.lastModified);
  }

  /** Puts the tags on a slide (its `.json`), through the same save the editor uses. */
  async setSlideTags(section: string, presentation: string, name: string, tags: readonly string[]): Promise<void> {
    const repo = await this.slideRepo(section, presentation);
    const loaded = await repo.get(name);
    const list = normalizeTags(tags);
    const { tags: _old, ...rest } = loaded.presentation.meta;
    await repo.save({ ...loaded.presentation, meta: list.length ? { ...rest, tags: list } : rest }, loaded.lastModified);
  }

  /**
   * Everything the search looks in: the project, every section, presentation and slide with its tags and text. Slides are read as plain JSON
   * (their names, tags, group names and narration), without drawing them, so a project of a few hundred slides is read in a moment.
   */
  async searchIndex(): Promise<SearchEntry[]> {
    const enc = encodeURIComponent;
    const out: SearchEntry[] = [];
    const project = await this.readProject();
    out.push({ level: "project", title: project.title, description: project.description, tags: project.tags, text: project.notes, to: "/project", where: "Project" });
    for (const sec of await this.listSections()) {
      const sm = await this.readSection(sec.folder);
      out.push({ level: "section", title: sm.title, description: sm.description, tags: sm.tags, text: sm.notes, to: `/project/${enc(sec.folder)}`, where: `${project.title} / ${sm.title}` });
      for (const pr of await this.listPresentations(sec.folder)) {
        const pm = await this.readPresentation(sec.folder, pr.folder);
        const where = `${sm.title} / ${pm.title}`;
        out.push({ level: "presentation", title: pm.title, description: pm.description, tags: pm.tags, text: pm.notes, to: `/project/${enc(sec.folder)}/${enc(pr.folder)}`, where: `${sm.title} / ${pm.title}` });
        const dir = await this.presentationDir(sec.folder, pr.folder);
        for (const slide of (await this.slides(sec.folder, pr.folder)).names) {
          let tags: string[] = [];
          let text = "";
          try {
            const j = JSON.parse((await readText(dir, `${slide}.json`)) ?? "{}") as { tags?: unknown; groups?: { name?: unknown; notes?: unknown; label?: unknown }[] };
            tags = Array.isArray(j.tags) ? normalizeTags(j.tags.filter((t): t is string => typeof t === "string")) : [];
            text = (j.groups ?? []).map((g) => [g.name, g.label, g.notes].filter((x) => typeof x === "string").join(" ")).join(" ");
          } catch { /* a slide whose JSON cannot be read is found by its name only */ }
          out.push({ level: "slide", title: slide, description: "", tags, text, to: `/p/${enc(sec.folder)}/${enc(pr.folder)}/setup/${enc(slide)}`, where });
        }
      }
    }
    return out;
  }

  async nextPresentationNumber(section: string): Promise<number | null> {
    return nextNumber(sortNumbered(await subfolders(await this.sectionDir(section))).map((n) => n.nn));
  }

  async createPresentation(section: string, title: string, nn?: number): Promise<string> {
    const bad = validateTitle(title);
    if (bad) throw new LibraryError("name-invalid", bad);
    const dir = await this.sectionDir(section);
    const siblings = sortNumbered(await subfolders(dir));
    // a story file's number counts too, so the next presentation does not share a number with an unrelated story
    const storyNumbers: number[] = [];
    for await (const e of dir.values()) { const sn = e.kind === "file" ? storyNameOf(e.name) : null; const n = sn ? parseFolder(sn) : null; if (n) storyNumbers.push(n.nn); }
    const number = nn ?? nextNumber([...siblings.map((n) => n.nn), ...storyNumbers]);
    if (number === null) throw new LibraryError("name-invalid", "All 99 presentation numbers are used.");
    const clash = validateNumber(number, siblings);
    if (clash) throw new LibraryError("name-taken", clash);
    const folder = folderName(number, title);
    if (siblings.some((s) => s.folder.toLowerCase() === folder.toLowerCase())) throw new LibraryError("name-taken", `"${folder}" already exists.`);
    const pdir = await dir.getDirectoryHandle(folder, { create: true });
    await writeText(pdir, INDEX_FILE, serializeIndex([]));
    return folder;
  }

  // ---- stories (Phase 72): <section>/<name>.story.md beside the presentation folder <name>/ ----

  /** The section's story files, in number order, with whether the presentation folder of the same name exists. */
  async listStories(section: string): Promise<StoryInfo[]> {
    const dir = await this.sectionDir(section);
    const folders = new Set(await subfolders(dir));
    const out: StoryInfo[] = [];
    for await (const e of dir.values()) {
      const name = e.kind === "file" ? storyNameOf(e.name) : null;
      const n = name ? parseFolder(name) : null;
      if (!name || !n) continue;
      const story = parseStory((await readText(dir, e.name)) ?? "");
      out.push({ name, nn: n.nn, title: story.title || titleOf(n.slug), presentation: folders.has(name) });
    }
    return out.sort((a, b) => a.nn - b.nn || a.name.localeCompare(b.name));
  }

  async readStory(section: string, name: string): Promise<Story> {
    const text = await readText(await this.sectionDir(section), storyFile(name));
    if (text === null) throw new LibraryError("not-found", `No story "${name}" in ${section}.`);
    const s = parseStory(text);
    return { ...s, name: s.name || name, prefix: s.prefix || (parseFolder(name)?.nn ?? 0).toString().padStart(2, "0") };
  }

  async writeStory(section: string, name: string, story: Story): Promise<void> {
    const bad = validateStory(story, name);
    if (bad) throw new LibraryError("name-invalid", bad);
    await writeText(await this.sectionDir(section), storyFile(name), serializeStory({ ...story, name }));
  }

  /** A new story file with the next number, shared with the presentation folders so the two pair up. Returns its name. */
  async createStory(section: string, title: string): Promise<string> {
    const bad = validateTitle(title);
    if (bad) throw new LibraryError("name-invalid", bad);
    const dir = await this.sectionDir(section);
    const used = [...(await subfolders(dir))];
    for await (const e of dir.values()) if (e.kind === "file" && storyNameOf(e.name)) used.push(storyNameOf(e.name)!);
    const number = nextNumber(used.map(parseFolder).filter((n): n is NonNullable<typeof n> => !!n).map((n) => n.nn));
    if (number === null) throw new LibraryError("name-invalid", "All 99 numbers are used in this section.");
    const name = folderName(number, title);
    if (used.some((u) => u.toLowerCase() === name.toLowerCase())) throw new LibraryError("name-taken", `"${name}" already exists.`);
    await writeText(dir, storyFile(name), serializeStory(newStory(title, number, name)));
    return name;
  }

  async deleteStory(section: string, name: string): Promise<void> {
    await (await this.sectionDir(section)).removeEntry(storyFile(name));
  }

  async deletePresentation(section: string, folder: string): Promise<void> {
    try {
      await (await this.sectionDir(section)).removeEntry(folder, { recursive: true });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "NotFoundError")) throw e;
    }
  }

  // ---- slides ----

  private async presentationDir(section: string, folder: string): Promise<DirLike> {
    try {
      return await (await this.sectionDir(section)).getDirectoryHandle(folder);
    } catch (e) {
      if (e instanceof LibraryError) throw e;
      throw new LibraryError("not-found", `No presentation "${folder}" in "${section}".`);
    }
  }

  /** The slides of one presentation folder, as the library the editor and player already work with. */
  async slideRepo(section: string, presentation: string): Promise<LibraryRepository> {
    return new FsRepository(await this.presentationDir(section, presentation), { reserved: [INDEX_FILE] });
  }

  /** The folder itself (the slide screens attach to it). */
  async presentationHandle(section: string, presentation: string): Promise<DirLike> {
    return this.presentationDir(section, presentation);
  }

  /** The slides in the order the presentation lists them; what the list does not know comes last, by name. */
  async slides(section: string, presentation: string): Promise<SlideList> {
    const dir = await this.presentationDir(section, presentation);
    const repo = await this.slideRepo(section, presentation);
    const entries = await repo.list();
    const names = reconcileOrder(parseIndex(await readText(dir, INDEX_FILE)), entries.map((e) => e.name));
    const byName = new Map(entries.map((e) => [e.name, e]));
    return { names, entries: names.map((n) => byName.get(n)!) };
  }

  async writeOrder(section: string, presentation: string, order: readonly string[]): Promise<void> {
    await writeText(await this.presentationDir(section, presentation), INDEX_FILE, serializeIndex(order));
  }

  /** Makes a slide (a Mermaid starter, or an empty SVG one) and puts it last in the order. */
  async createSlide(section: string, presentation: string, name: string, from?: { kind?: SourceKind; source?: string }): Promise<void> {
    const repo = await this.slideRepo(section, presentation);
    const before = (await this.slides(section, presentation)).names;
    if (from?.kind === "svg") await repo.create({ name, source: from.source ?? "", meta: emptySvgMeta() });
    else await repo.create({ name, source: from?.source ?? STARTER_SLIDE, meta: emptyMeta() });
    await this.writeOrder(section, presentation, [...before, name]);
  }

  /** `<slide>.png` next to the slide's `.json`: its picture on the presentation screen. */
  async readThumbnail(section: string, presentation: string, name: string): Promise<{ blob: Blob; lastModified: number } | null> {
    const dir = await this.presentationDir(section, presentation);
    try {
      const f = await (await dir.getFileHandle(`${name}.png`)).getFile();
      return { blob: new Blob([await f.arrayBuffer()], { type: "image/png" }), lastModified: f.lastModified };
    } catch (e) {
      if (e instanceof DOMException && e.name === "NotFoundError") return null;
      throw e;
    }
  }

  async writeThumbnail(section: string, presentation: string, name: string, png: Uint8Array): Promise<void> {
    const dir = await this.presentationDir(section, presentation);
    const w = await (await dir.getFileHandle(`${name}.png`, { create: true })).createWritable();
    await w.write(png);
    await w.close();
  }

  async deleteSlide(section: string, presentation: string, name: string): Promise<void> {
    const repo = await this.slideRepo(section, presentation);
    try {
      await (await this.presentationDir(section, presentation)).removeEntry(`${name}.png`);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "NotFoundError")) throw e;
    }
    const before = (await this.slides(section, presentation)).names;
    await repo.delete(name);
    await this.writeOrder(section, presentation, before.filter((n) => n.toLowerCase() !== name.toLowerCase()));
  }
}

export { pad, slugOf, parseTagsInput };
