/**
 * Entry point for the Cockpit module build.
 *
 * This file imports the KataModule component and mounts it into
 * the #kata-app container. In a real Cockpit deployment, this is
 * the file referenced by manifest.json → tools.index.
 *
 * The webpack config bundles this + all dependencies into dist/index.js
 * and dist/index.css. Cockpit loads them automatically when the user
 * navigates to the "Kata Containers" tool.
 */

import React from "react";
import { createRoot } from "react-dom/client";
import "./globals.css";
import { KataModule } from "./components/kata/KataModule";

const container = document.getElementById("kata-app");
if (container) {
  const root = createRoot(container);
  root.render(
    <React.StrictMode>
      <KataModule />
    </React.StrictMode>
  );
}
