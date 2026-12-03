import { describe, it, expect } from 'vitest';
import { DEV_MODULE_SPEC, isVersionableModuleId, versionDevSpecifiers } from '../devModuleVersioning.js';

// The dev-server version tag has to reach EVERY module specifier, relative ones
// included. Versioning only the root-relative form left one file reachable at
// two URLs; the browser evaluated it twice and the duplicated `createContext()`
// in ConfirmDialog.jsx made `useConfirm()` answer "cancel" everywhere — the tap
// on the salon's Logout did nothing at all. These tests pin the rewrite that
// prevents that.
const V = 'abc123';

describe('dev module versioning', () => {
  it('tags relative specifiers, not just /src/ ones', () => {
    const code = [
      'import { ConfirmProvider } from "./components/ConfirmDialog";',
      "import { api } from '/src/lib/api.js';",
      'import "./styles.css";',
      'const lazy = import("./x.js");',
      'import up from "../lib/y.js";',
    ].join('\n');
    const out = versionDevSpecifiers(code, V);

    expect(out).toContain('"./components/ConfirmDialog?v=abc123"');
    expect(out).toContain("'/src/lib/api.js?v=abc123'");
    expect(out).toContain('"./styles.css?v=abc123"');
    expect(out).toContain('"./x.js?v=abc123"');
    expect(out).toContain('"../lib/y.js?v=abc123"');
  });

  it('leaves packages, absolute URLs and non-specifiers alone', () => {
    const code = [
      'import React from "react";',
      'import { cx } from "@scope/pkg/sub";',
      'const url = "https://backend.mynaai.in/api/x";',
      'const path = "/account";',
    ].join('\n');
    expect(versionDevSpecifiers(code, V)).toBe(code);
  });

  it('is idempotent, so a re-transform cannot double-tag or fork a URL', () => {
    const once = versionDevSpecifiers('import a from "./a.js";', V);
    expect(versionDevSpecifiers(once, V)).toBe(once);
    // A later HMR query keeps the version instead of appending a second one.
    const withQuery = versionDevSpecifiers('import a from "./a.js?t=99";', V);
    expect(withQuery).toContain('./a.js?t=99&v=abc123');
    expect(versionDevSpecifiers(withQuery, V)).toBe(withQuery);
  });

  it('versions every importer of one module onto the SAME url', () => {
    // App.jsx uses the relative form, SalonScreens.jsx the resolved one; both
    // have to end up pointing at one module instance.
    const app = versionDevSpecifiers('import x from "./ConfirmDialog";', V);
    const salon = versionDevSpecifiers('import x from "/src/components/ConfirmDialog.jsx";', V);
    expect(app).toContain('./ConfirmDialog?v=abc123');
    expect(salon).toContain('/src/components/ConfirmDialog.jsx?v=abc123');
  });

  it('only rewrites JavaScript modules', () => {
    expect(isVersionableModuleId('/repo/src/App.jsx')).toBe(true);
    expect(isVersionableModuleId('/repo/src/lib/api.js?t=1')).toBe(true);
    expect(isVersionableModuleId('/repo/src/styles.css')).toBe(false);
    expect(isVersionableModuleId('/repo/src/assets/logo.png')).toBe(false);
  });

  it('has no global-regex state that could skip a specifier on reuse', () => {
    // `String.replace` resets `lastIndex`, but assert it so a future refactor
    // that keeps the regex between calls cannot silently drop matches.
    versionDevSpecifiers('import a from "./a";', V);
    expect(DEV_MODULE_SPEC.lastIndex).toBe(0);
    expect(versionDevSpecifiers('import b from "./b";', V)).toContain('./b?v=abc123');
  });
});
