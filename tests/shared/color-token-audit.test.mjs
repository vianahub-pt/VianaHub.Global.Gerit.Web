import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { scanRepository, scanText, summarize } from "../../scripts/design-system/audit-colors.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const legacyBudget = {
  // Debt ceilings measured on this branch after central CSS declarations were excluded.
  // Lower these ceilings when legacy styles are migrated; they are aggregate budgets, not per-file exceptions.
  "fixed-tailwind-palette-class": 353,
  "literal-color-value": 11,
  "arbitrary-tailwind-color": 0,
  "named-css-color": 0,
};

test("deteta cores fixas, classes de paleta Tailwind e cores arbitrárias com linha", () => {
  const source = [
    '<div className="bg-red-500 text-white" />',
    '<div className="border-[#027DB6]" />',
    'const color = "rgba(1, 2, 3, 0.5)";',
    'const named = { color: "rebeccapurple" };',
  ].join("\n");
  const findings = scanText(source, "fixture.tsx");
  assert.deepEqual(findings.map(item => item.category).sort(), [
    "arbitrary-tailwind-color",
    "fixed-tailwind-palette-class",
    "fixed-tailwind-palette-class",
    "literal-color-value",
    "named-css-color",
  ]);
  assert.ok(findings.every(item => Number.isInteger(item.line) && item.line > 0));
});

test("não sinaliza consumo de tokens semânticos ou funções CSS com variáveis", () => {
  const source = [
    '<button className="bg-primary text-primary-foreground border-border focus-visible:ring-ring" />',
    'box-shadow: hsl(var(--primary) / 0.14);',
    'backgroundColor: "rgb(var(--surface))",',
    'color: var(--destructive);',
    'color: currentColor;',
    'color: transparent;',
    '<div className="bg-transparent border-transparent" />',
  ].join("\n");
  assert.deepEqual(scanText(source, "fixture.tsx"), []);
});

test("inventário do repositório não excede a dívida legada medida e não recria clockfy", () => {
  const result = scanRepository();
  const summary = summarize(result.violations);
  assert.equal(result.clockfyDefinitionPresent, false, "a paleta paralela clockfy foi reintroduzida");
  assert.deepEqual(result.clockfyReferences, [], "há referências clockfy em fontes de produto");
  for (const [category, maximum] of Object.entries(legacyBudget)) {
    const actual = summary.byCategory[category] ?? 0;
    assert.ok(actual <= maximum, `${category}: ${actual} ocorrências excedem o limite legado ${maximum}`);
  }
});

test("as páginas de listagem de Clients migradas permanecem sem cores fora dos tokens", () => {
  const migratedFiles = [
    "domains/operations/clients/clients-page.tsx",
    "domains/operations/clients/clients-v1.tsx",
  ];
  const remaining = scanRepository().violations.filter(item => migratedFiles.includes(item.file));
  assert.deepEqual(remaining, []);

  const clientsPage = fs.readFileSync(path.join(root, migratedFiles[0]), "utf8");
  const clientsV1 = fs.readFileSync(path.join(root, migratedFiles[1]), "utf8");
  assert.match(clientsPage, /client\.isActive\s*\?\s*"bg-success-soft text-success-soft-foreground"\s*:\s*"bg-destructive-soft text-destructive-soft-foreground"/);
  assert.match(clientsPage, /<PowerOff className="h-4 w-4 text-destructive"/);
  assert.match(clientsPage, /<Power className="h-4 w-4 text-success"/);
  assert.match(clientsPage, /<Trash2 className="h-4 w-4 text-destructive"/);
  assert.match(clientsV1, /active \? "bg-success-soft text-success-soft-foreground" : "bg-muted text-muted-foreground"/);
  assert.match(clientsV1, /<PowerOff className="h-4 w-4 text-destructive"/);
  assert.match(clientsV1, /<Power className="h-4 w-4 text-success"/);
  assert.match(clientsV1, /<Trash2 className="h-4 w-4 text-destructive"/);
});

test("Tailwind mantém apenas mapeamentos semânticos, sem cores literais próprias", () => {
  const tailwind = fs.readFileSync(path.join(root, "tailwind.config.js"), "utf8");
  assert.deepEqual(scanText(tailwind, "tailwind.config.js"), []);
});
