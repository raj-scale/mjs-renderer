import { createRoot } from "react-dom/client";
import { createHashRouter, RouterProvider, Navigate } from "react-router-dom";
import { LibraryPage } from "./ui/LibraryPage";
import { ProjectPage } from "./ui/ProjectPage";
import { StoryPage } from "./ui/StoryPage";
import { ScopeGate } from "./ui/ScopeGate";
import { SetupPage } from "./ui/SetupPage";
import { ControlPage } from "./ui/ControlPage";
import { PresentationPage } from "./ui/PresentationPage";
import "./ui/app.css";
import "./ui/theme.css";
import "./ui/dark.css";
import "./ui/presenter.css";
import "./ui/project.css";
import { ImagesPage } from "./ui/ImagesPage";
import { TemplatesPage } from "./ui/TemplatesPage";
import { StylesPage } from "./ui/StylesPage";
import { SkillsPage } from "./ui/SkillsPage";
import { KitPage } from "./ui/KitPage";
import { applyTheme, getTheme } from "./ui/theme";

applyTheme(getTheme());
// The control and presentation windows are separate pages: a change made in one reaches the other through localStorage.
window.addEventListener("storage", (e) => { if (e.key === "dp.theme") applyTheme(getTheme()); });

// A data router is required for useBlocker (unsaved-change guard).
const router = createHashRouter([
  // The project (Phase 49): sections, presentations and their slides. A slide's screens live under /p/<section>/<presentation>/.
  { path: "/project", element: <ProjectPage /> },
  { path: "/images", element: <ImagesPage /> },
  { path: "/templates", element: <TemplatesPage /> },
  { path: "/templates/:folder", element: <TemplatesPage /> },
  { path: "/skills", element: <SkillsPage /> },
  { path: "/kit", element: <KitPage /> },
  { path: "/styles", element: <StylesPage /> },
  { path: "/styles/:name", element: <StylesPage /> },
  { path: "/project/:section", element: <ProjectPage /> },
  { path: "/project/:section/:presentation", element: <ProjectPage /> },
  { path: "/story/:section/:name", element: <StoryPage /> },
  {
    path: "/p/:section/:presentation",
    element: <ScopeGate />,
    children: [
      { path: "setup/:name", element: <SetupPage /> },
      { path: "control/:name", element: <ControlPage /> },
    ],
  },
  // The older flat library, still reachable.
  { path: "/library", element: <LibraryPage /> },
  { path: "/setup/:name", element: <SetupPage /> },
  { path: "/control/:name", element: <ControlPage /> },
  { path: "/present", element: <PresentationPage /> },
  { path: "*", element: <Navigate to="/project" replace /> },
]);

createRoot(document.getElementById("root")!).render(<RouterProvider router={router} />);
