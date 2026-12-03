import { createRoot } from "react-dom/client";
import { createHashRouter, RouterProvider, Navigate } from "react-router-dom";
import { LibraryPage } from "./ui/LibraryPage";
import { SetupPage } from "./ui/SetupPage";
import { ControlPage } from "./ui/ControlPage";
import { PresentationPage } from "./ui/PresentationPage";
import "./ui/app.css";
import "./ui/theme.css";

// A data router is required for useBlocker (unsaved-change guard).
const router = createHashRouter([
  { path: "/library", element: <LibraryPage /> },
  { path: "/setup/:name", element: <SetupPage /> },
  { path: "/control/:name", element: <ControlPage /> },
  { path: "/present", element: <PresentationPage /> },
  { path: "*", element: <Navigate to="/library" replace /> },
]);

createRoot(document.getElementById("root")!).render(<RouterProvider router={router} />);
