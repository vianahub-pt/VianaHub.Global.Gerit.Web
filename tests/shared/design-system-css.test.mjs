import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const tailwind = require("tailwindcss");
const tailwindConfig = require("../../tailwind.config.js");
const globalsCss = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");

function themeTokens(theme) {
  const selector = theme === "dark" ? "\\.dark" : ":root";
  const match = globalsCss.match(new RegExp(selector + "\\s*\\{([\\s\\S]*?)\\n\\s*\\}", "m"));
  assert.ok(match, `missing CSS block for ${theme}`);
  return Object.fromEntries([...match[1].matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [
    name,
    value.trim().split(/\s*\/\* /)[0].trim(),
  ]));
}

async function generateUtilities(classes) {
  const content = [...tailwindConfig.content, { raw: `<div class="${classes.join(" ")}"></div>`, extension: "html" }];
  const config = { ...tailwindConfig, content };
  const result = await postcss([tailwind(config)]).process("@tailwind utilities;", {
    from: path.join(root, "design-system-token-test.css"),
  });
  return result.root;
}

function declarationsFor(css, className) {
  const selector = `.${className.replaceAll("/", "\\/")}`;
  let declarations;
  css.walkRules((rule) => {
    if (rule.selector === selector) {
      declarations = Object.fromEntries(rule.nodes
        .filter((node) => node.type === "decl")
        .map((node) => [node.prop, node.value]));
    }
  });
  assert.ok(declarations, `Tailwind did not generate ${selector}`);
  return declarations;
}

function resolveTokenExpression(value, tokens) {
  return value.replace(/var\(--([\w-]+)\)/g, (_match, name) => {
    assert.ok(tokens[name], `missing --${name}`);
    return tokens[name];
  });
}

test("Tailwind scans components and compiles semantic tokens with valid alpha values", async () => {
  assert.ok(tailwindConfig.content.some((entry) => entry.includes("./components/")));
  assert.ok(tailwindConfig.content.some((entry) => entry.includes("./shared/")));
  assert.ok(tailwindConfig.content.some((entry) => entry.includes("./domains/")));
  assert.ok(tailwindConfig.content.some((entry) => entry.includes("./platform/")));
  assert.ok(tailwindConfig.content.some((entry) => entry.includes("./app/")));

  const classes = [
    "bg-primary", "bg-primary/18", "bg-primary/14", "text-primary-foreground", "bg-brand", "bg-brand/20", "text-brand-foreground", "bg-action", "text-action-foreground", "bg-foreground/10",
    "border-border/40", "border-destructive/40",
    "bg-success", "bg-success/40", "bg-destructive/25", "bg-surface", "bg-surface/75",
    "ring-ring/55", "ring-destructive/55", "bg-scrim/50", "bg-background/72", "bg-background/88",
    "bg-sidebar-submenu", "text-sidebar-muted-foreground", "ring-sidebar-ring",
  ];
  const css = await generateUtilities(classes);

  assert.equal(declarationsFor(css, "bg-primary")["--tw-bg-opacity"], "1");
  assert.equal(declarationsFor(css, "bg-primary")["background-color"], "hsl(var(--primary) / var(--tw-bg-opacity, 1))");
  assert.equal(declarationsFor(css, "bg-primary/18")["background-color"], "hsl(var(--primary) / 0.18)");
  assert.equal(declarationsFor(css, "bg-primary/14")["background-color"], "hsl(var(--primary) / 0.14)");
  assert.equal(declarationsFor(css, "text-primary-foreground")["color"], "hsl(var(--primary-foreground) / var(--tw-text-opacity, 1))");
  assert.equal(declarationsFor(css, "bg-brand")["background-color"], "hsl(var(--brand) / var(--tw-bg-opacity, 1))");
  assert.equal(declarationsFor(css, "bg-brand/20")["background-color"], "hsl(var(--brand) / 0.2)");
  assert.equal(declarationsFor(css, "text-brand-foreground")["color"], "hsl(var(--brand-foreground) / var(--tw-text-opacity, 1))");
  assert.equal(declarationsFor(css, "bg-action")["background-color"], "hsl(var(--action) / var(--tw-bg-opacity, 1))");
  assert.equal(declarationsFor(css, "text-action-foreground")["color"], "hsl(var(--action-foreground) / var(--tw-text-opacity, 1))");
  assert.equal(declarationsFor(css, "bg-foreground/10")["background-color"], "hsl(var(--foreground) / 0.1)");
  assert.equal(declarationsFor(css, "border-border/40")["border-color"], "hsl(var(--border) / 0.4)");
  assert.equal(declarationsFor(css, "border-destructive/40")["border-color"], "hsl(var(--destructive) / 0.4)");
  assert.equal(declarationsFor(css, "bg-success")["background-color"], "hsl(var(--success) / var(--tw-bg-opacity, 1))");
  assert.equal(declarationsFor(css, "bg-success/40")["background-color"], "hsl(var(--success) / 0.4)");
  assert.equal(declarationsFor(css, "bg-destructive/25")["background-color"], "hsl(var(--destructive) / 0.25)");
  assert.equal(declarationsFor(css, "bg-surface")["background-color"], "hsl(var(--surface) / var(--tw-bg-opacity, 1))");
  assert.equal(declarationsFor(css, "bg-surface/75")["background-color"], "hsl(var(--surface) / 0.75)");
  assert.equal(declarationsFor(css, "ring-ring/55")["--tw-ring-color"], "hsl(var(--ring) / 0.55)");
  assert.equal(declarationsFor(css, "ring-destructive/55")["--tw-ring-color"], "hsl(var(--destructive) / 0.55)");
  assert.equal(declarationsFor(css, "bg-scrim/50")["background-color"], "hsl(var(--scrim) / 0.5)");
  assert.equal(declarationsFor(css, "bg-background/72")["background-color"], "hsl(var(--background) / 0.72)");
  assert.equal(declarationsFor(css, "bg-background/88")["background-color"], "hsl(var(--background) / 0.88)");
  assert.equal(declarationsFor(css, "bg-sidebar-submenu")["background-color"], "hsl(var(--sidebar-submenu) / var(--tw-bg-opacity, 1))");
  assert.equal(declarationsFor(css, "text-sidebar-muted-foreground")["color"], "hsl(var(--sidebar-muted-foreground) / var(--tw-text-opacity, 1))");

  const sheetCss = await generateUtilities(["bg-primary"]);
  assert.equal(declarationsFor(sheetCss, "bg-scrim/80")["background-color"], "hsl(var(--scrim) / 0.8)");
});

test("the shared default button uses the action tokens without changing primary text semantics", () => {
  const button = fs.readFileSync(path.join(root, "shared/ui/button.tsx"), "utf8");
  const alertDialog = fs.readFileSync(path.join(root, "shared/ui/alert-dialog.tsx"), "utf8");
  assert.match(button, /default:\s*"bg-action text-action-foreground hover:bg-action-hover"/);
  assert.match(alertDialog, /bg-action[\s\S]*text-action-foreground[\s\S]*hover:bg-action-hover/);
  assert.doesNotMatch(button, /default:\s*"bg-primary text-primary-foreground/);
  assert.match(globalsCss, /button\.bg-primary[\s\S]*?background-color:\s*hsl\(var\(--action\)\)/);
});

test("toast close icons use an opaque semantic foreground for contrast", () => {
  const toast = fs.readFileSync(path.join(root, "shared/ui/toast.tsx"), "utf8");
  assert.match(toast, /absolute right-2 top-2 rounded-md p-1 text-muted-foreground opacity-0/);
  assert.doesNotMatch(toast, /text-foreground\/50/);
});

test("semantic Gerit typography utilities preserve the existing rendered scale", async () => {
  const expected = [
    ["text-gerit-grid-control", "font-size", "0.65rem"],
    ["text-gerit-dashboard-timeline-label", "font-size", "0.72rem"],
    ["text-gerit-sidebar-label", "font-size", "0.74rem"],
    ["text-gerit-dashboard-summary", "font-size", "0.92rem"],
    ["text-gerit-profile-menu-item", "font-size", "1.08rem"],
    ["text-gerit-profile-name", "font-size", "1.65rem"],
    ["text-gerit-profile-avatar", "font-size", "1.9rem"],
    ["text-gerit-auth-title", "font-size", "2rem"],
    ["tracking-gerit-page-title", "letter-spacing", "0.03em"],
    ["tracking-gerit-control-label", "letter-spacing", "0.06em"],
    ["tracking-gerit-grid-label", "letter-spacing", "0.08em"],
    ["tracking-gerit-sidebar-label", "letter-spacing", "0.12em"],
    ["tracking-gerit-grid-control", "letter-spacing", "0.14em"],
    ["tracking-gerit-insight-heading", "letter-spacing", "0.28em"],
    ["tracking-gerit-form-section", "letter-spacing", "0.2em"],
    ["tracking-gerit-overline", "letter-spacing", "0.3em"],
    ["tracking-gerit-brand", "letter-spacing", "0.42em"],
    ["tracking-gerit-auth-title", "letter-spacing", "-0.04em"],
  ];
  const css = await generateUtilities(expected.map(([className]) => className));
  for (const [className, property, value] of expected) {
    assert.equal(declarationsFor(css, className)[property], value, className + " must preserve its current computed value");
  }

  function sourceFiles(directory) {
    if (!fs.existsSync(directory)) return [];
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return sourceFiles(entryPath);
      return /\.(?:js|jsx|ts|tsx)$/.test(entry.name) ? [entryPath] : [];
    });
  }
  const source = ["app", "components", "core", "domains", "pages", "platform", "shared", "src"]
    .flatMap(sourceFiles)
    .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
    .join("\n");
  assert.doesNotMatch(source, /\b(?:text|tracking)-\[[^\]]+\]/, "production typography must use named scale tokens");
});

test("global variables feed generated utilities in Light and Dark and propagate a controlled token change", async () => {
  const light = themeTokens("light");
  const dark = themeTokens("dark");
  assert.equal(light.scrim, "0 0% 0%");
  assert.equal(dark.scrim, "0 0% 0%");
  assert.notEqual(light.surface, dark.surface);
  assert.notEqual(light.border, dark.border);

  const css = await generateUtilities(["bg-primary/18", "bg-success/40", "bg-destructive/25", "bg-surface/75"]);
  const primaryExpression = declarationsFor(css, "bg-primary/18")["background-color"];
  assert.equal(resolveTokenExpression(primaryExpression, light), `hsl(${light.primary} / 0.18)`);
  assert.equal(resolveTokenExpression(primaryExpression, dark), `hsl(${dark.primary} / 0.18)`);

  const changedLight = { ...light, primary: "120 100% 50%" };
  assert.equal(resolveTokenExpression(primaryExpression, changedLight), "hsl(120 100% 50% / 0.18)");
  assert.notEqual(
    resolveTokenExpression(primaryExpression, changedLight),
    resolveTokenExpression(primaryExpression, light),
    "a central primary change must propagate to its utility consumer",
  );

  assert.equal(resolveTokenExpression(declarationsFor(css, "bg-success/40")["background-color"], dark), `hsl(${dark.success} / 0.4)`);
  assert.equal(resolveTokenExpression(declarationsFor(css, "bg-destructive/25")["background-color"], dark), `hsl(${dark.destructive} / 0.25)`);
  assert.equal(resolveTokenExpression(declarationsFor(css, "bg-surface/75")["background-color"], dark), `hsl(${dark.surface} / 0.75)`);
});

test("scrims preserve the intended layers and keep modal interactions untouched", () => {
  const sheet = fs.readFileSync(path.join(root, "components/ui/sheet.tsx"), "utf8");
  const shell = fs.readFileSync(path.join(root, "shared/layout/workspace-shell.tsx"), "utf8");
  const alertDialog = fs.readFileSync(path.join(root, "shared/ui/alert-dialog.tsx"), "utf8");

  assert.match(sheet, /bg-scrim\/80/);
  assert.match(shell, /bg-scrim\/50/);
  assert.match(alertDialog, /bg-scrim\/50/);
  assert.doesNotMatch(`${sheet}\n${shell}\n${alertDialog}`, /bg-black\/(?:50|80)/);
  assert.equal((globalsCss.match(/--scrim:\s*0 0% 0%;/g) ?? []).length, 2);
  assert.match(sheet, /SheetPrimitive\.Overlay[\s\S]*?data-\[state=open\]:animate-in/);
  assert.match(alertDialog, /AlertDialogPrimitive\.Overlay[\s\S]*?data-\[state=open\]:animate-in/);
});

test("UI helper directories are included in the audited source roots", () => {
  const auditor = fs.readFileSync(path.join(root, "scripts/design-system/audit-colors.mjs"), "utf8");
  assert.match(auditor, /"hooks"/);
  assert.match(auditor, /"lib"/);
  assert.ok(fs.existsSync(path.join(root, "hooks/use-mobile.tsx")));
  assert.ok(fs.existsSync(path.join(root, "lib/utils.ts")));
});

test("content panels use borders without decorative shadows", () => {
  const panelFiles = [
    "shared/hub-grid/hub-grid.tsx",
    "shared/layout/module-placeholder.tsx",
    "domains/operations/actions/actions-page.tsx",
    "domains/operations/actions/action-form-page.tsx",
    "domains/operations/clients/clients-page.tsx",
    "domains/operations/clients/clients-v1.tsx",
    "domains/operations/clients/clients-details.tsx",
    "domains/operations/clients/clients-v1-addresses.tsx",
    "domains/operations/clients/clients-v1-contacts.tsx",
    "domains/operations/clients/clients-create.tsx",
    "domains/operations/equipment-types/equipment-types-page.tsx",
    "domains/operations/equipment-types/equipment-type-form-page.tsx",
    "domains/operations/equipments/equipments-page.tsx",
    "domains/operations/resources/resources-page.tsx",
    "domains/operations/resources/resource-form-page.tsx",
    "domains/operations/roles/roles-page.tsx",
    "domains/operations/roles/role-form-page.tsx",
    "domains/operations/teams/teams-page.tsx",
    "domains/operations/teams/team-form-page.tsx",
    "domains/operations/users/users-page.tsx",
    "domains/operations/users/user-form-page.tsx",
    "domains/operations/vehicles/vehicles-page.tsx",
    "domains/identity/preferences/user-preferences-page.tsx",
    "domains/workspace/dashboard/dashboard-insights.tsx",
  ];
  for (const relativePath of panelFiles) {
    const source = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.doesNotMatch(source, /(?:dark:)?shadow-(?:inner|sm|md|lg|xl|2xl|\[[^\]]+\])/,
      `${relativePath} should keep content panels visually flat`);
  }
});
