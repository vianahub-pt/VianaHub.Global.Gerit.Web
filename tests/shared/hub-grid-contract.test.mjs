import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const gridPath = resolve(root, "shared/hub-grid/hub-grid.tsx");
const gridSource = readFileSync(gridPath, "utf8");

function trackedTsxFiles() {
  return execFileSync("git", ["ls-files", "-z", "--", "*.tsx", "*.jsx"], { cwd: root })
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .filter((file) => existsSync(resolve(root, file)))
    .map((file) => resolve(root, file));
}

function parse(file) {
  return ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.JSX);
}

test("HubGrid public props and component no longer declare or consume title/subtitle", () => {
  const source = parse(gridPath);
  let propsInterface;
  let component;
  function visit(node) {
    if (ts.isInterfaceDeclaration(node) && node.name.text === "HubGridProps") propsInterface = node;
    if (ts.isFunctionDeclaration(node) && node.name?.text === "HubGrid") component = node;
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(propsInterface, "HubGridProps must remain public");
  assert.ok(component, "HubGrid must remain exported");
  const propNames = propsInterface.members
    .filter((member) => member.name)
    .map((member) => member.name.getText(source));
  assert.ok(!propNames.includes("title") && !propNames.includes("subtitle"));
  const bindingNames = component.parameters[0]?.name?.elements?.map((element) => element.name.getText(source)) ?? [];
  assert.ok(!bindingNames.includes("title") && !bindingNames.includes("subtitle"));
});

test("no tracked JSX consumer passes title or subtitle to HubGrid", () => {
  let gridsFound = 0;
  for (const file of trackedTsxFiles()) {
    const source = parse(file);
    const hubGridNames = new Set(["HubGrid"]);
    function findImports(node) {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const moduleName = node.moduleSpecifier.text;
        if (moduleName === "@/shared/hub-grid" || /(?:^|\/)shared\/hub-grid$/.test(moduleName)) {
          const bindings = node.importClause?.namedBindings;
          if (bindings && ts.isNamedImports(bindings)) {
            for (const element of bindings.elements) {
              if ((element.propertyName?.text ?? element.name.text) === "HubGrid") hubGridNames.add(element.name.text);
            }
          }
        }
      }
      ts.forEachChild(node, findImports);
    }
    findImports(source);
    function inspect(node) {
      if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && ts.isIdentifier(node.tagName) && hubGridNames.has(node.tagName.text)) {
        gridsFound++;
        const attrs = node.attributes.properties.filter(ts.isJsxAttribute).map((attribute) => attribute.name.getText(source));
        assert.ok(!attrs.includes("title"), `${file} must not pass title to HubGrid`);
        assert.ok(!attrs.includes("subtitle"), `${file} must not pass subtitle to HubGrid`);
      }
      ts.forEachChild(node, inspect);
    }
    inspect(source);
  }
  assert.ok(gridsFound > 0, "tracked source should contain HubGrid consumers");
});

test("external list headings and all four locale values remain available", () => {
  const externalHeaders = [
    ["domains/operations/actions/actions-page.tsx", "actions"],
    ["domains/operations/clients/clients-page.tsx", "clients"],
    ["domains/operations/clients/clients-v1.tsx", "clients"],
    ["domains/operations/equipment-types/equipment-types-page.tsx", "equipmentTypes"],
    ["domains/operations/equipments/equipments-page.tsx", "equipments"],
    ["domains/operations/resources/resources-page.tsx", "resources"],
    ["domains/operations/roles/roles-page.tsx", "roles"],
    ["domains/operations/teams/teams-page.tsx", "teams"],
    ["domains/operations/users/users-page.tsx", "users"],
    ["domains/operations/vehicles/vehicles-page.tsx", "vehicles"],
  ];
  for (const [file, key] of externalHeaders) {
    const source = readFileSync(resolve(root, file), "utf8");
    const headings = [...source.matchAll(/<h1\b[\s\S]*?<\/h1>/g)].map(([heading]) => heading);
    const subtitles = [...source.matchAll(/<p\b[\s\S]*?<\/p>/g)].map(([subtitle]) => subtitle);
    assert.ok(headings.some((heading) => heading.includes(`t("${key}.title")`)), `${file} keeps its external title`);
    assert.ok(subtitles.some((subtitle) => subtitle.includes(`t("${key}.subtitle")`)), `${file} keeps its external subtitle`);
  }

  const titleGroups = ["actions", "clients", "clients.addresses", "clients.contacts", "equipmentTypes", "equipments", "resources", "roles", "teams", "users", "vehicles"];
  for (const locale of ["pt-PT", "pt-BR", "en-US", "es-ES"]) {
    const translations = JSON.parse(readFileSync(resolve(root, `locales/${locale}/common.json`), "utf8"));
    for (const group of titleGroups) {
      for (const suffix of ["title", "subtitle"]) {
        const key = `${group}.${suffix}`;
        assert.equal(typeof translations[key], "string", `${locale} retains ${key}`);
        assert.ok(translations[key].length > 0, `${locale} keeps ${key} translated`);
      }
    }
  }
});

test("HubGrid pagination, filtering, search, density and semantic table contracts remain", () => {
  for (const pattern of [
    /onSearchChange\(event\.target\.value\)/,
    /onValueChange=\{onStatusFilterChange\}/,
    /onDensityChange\(option\.key\)/,
    /onPageChange\(page - 1\)/,
    /onPageChange\(page \+ 1\)/,
    /aria-busy=\{loading\}/,
    /<table\b/,
    /<thead>/,
    /aria-sort=\{/,
  ]) assert.match(gridSource, pattern);
});

test("HubGrid places the item count after the page-size selector in the footer", () => {
  const footerStart = gridSource.indexOf("<footer");
  assert.notEqual(footerStart, -1, "pagination footer should exist");
  const toolbar = gridSource.slice(0, footerStart);
  const footer = gridSource.slice(footerStart);
  const pageSizeSelect = footer.indexOf("<HubSelect");
  const itemCount = footer.indexOf("{pageCaption}");

  assert.equal(toolbar.includes("{pageCaption}"), false, "item count should leave the filter toolbar");
  assert.ok(pageSizeSelect >= 0 && itemCount > pageSizeSelect, "item count must follow the page-size HubSelect");
});

test("HubGrid announces background loading without adding toolbar height", () => {
  assert.match(gridSource, /\{loading && items\.length > 0 \? \(\s*<p role="status" aria-live="polite" className="sr-only">/);
  assert.doesNotMatch(gridSource, /loading && items\.length > 0[\s\S]{0,300}mt-4/);
  assert.match(gridSource, /aria-busy=\{loading\}/);
});

test("HubGrid filter and density toolbar uses compact vertical padding", () => {
  assert.match(gridSource, /border-b border-border\/80 bg-muted px-6 pt-3 pb-2/);
});

test("HubGrid can disable its status selector without changing its default behavior", () => {
  assert.match(gridSource, /statusFilterDisabled\?: boolean/);
  assert.match(gridSource, /statusFilterDisabled = false/);
  assert.match(gridSource, /disabled=\{statusFilterDisabled\}/);
  assert.match(gridSource, /statusFilterPlaceholder\?: string/);
  assert.match(gridSource, /statusFilterId\?: string/);
  assert.match(gridSource, /statusFilterTestId\?: string/);
  assert.match(gridSource, /placeholder=\{statusFilterPlaceholder\}/);
  assert.match(gridSource, /testId=\{statusFilterTestId\}/);
  assert.match(gridSource, /tableMinWidthOverride \?\? `\$\{columnCount \* 9\}rem`/);
  assert.match(gridSource, /style=\{column\.width \? \{ width: column\.width \} : undefined\}/);
});
