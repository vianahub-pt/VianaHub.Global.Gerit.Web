import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { scanRepository, scanText } from "../../scripts/design-system/audit-colors.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const colorDebtBaseline = JSON.parse(fs.readFileSync(path.join(root, "tests/shared/fixtures/color-debt-baseline.json"), "utf8"));

function findingIdentityCounts(findings) {
  const findingsByLine = new Map();
  const lineSeparator = String.fromCharCode(0);
  for (const finding of findings) {
    const lineKey = finding.file + lineSeparator + finding.line;
    if (!findingsByLine.has(lineKey)) findingsByLine.set(lineKey, []);
    findingsByLine.get(lineKey).push(finding);
  }
  const counts = new Map();
  for (const finding of findings) {
    let context = finding.purpose;
    for (const sameLineFinding of findingsByLine.get(finding.file + lineSeparator + finding.line)) {
      context = context.replaceAll(sameLineFinding.occurrence, "<color>");
    }
    const normalizedContext = context.replace(/\s+/g, " ").trim();
    const contextHash = createHash("sha256").update(normalizedContext).digest("hex");
    const identity = JSON.stringify([finding.file, finding.category, finding.occurrence, contextHash]);
    counts.set(identity, (counts.get(identity) ?? 0) + 1);
  }
  return counts;
}

function assertFindingsWithinBaseline(findings, baselineOccurrences) {
  const baselineCounts = new Map(baselineOccurrences.map(([file, category, occurrence, contextHash, count]) => [
    JSON.stringify([file, category, occurrence, contextHash]), count,
  ]));
  for (const [identity, count] of findingIdentityCounts(findings)) {
    assert.ok((baselineCounts.get(identity) ?? 0) >= count, `finding de cor novo ou deslocado fora da baseline: ${identity}`);
  }
}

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

test("deteta cores literais em utilities arbitrárias sem confundir consumo de tokens", () => {
  const findings = scanText([
    '<div className="shadow-[0_10px_30px_rgba(0,0,0,0.08)]" />',
    '<div className="ring-[0_0_0_2px_rgba(1,2,3,0.2)]" />',
    '<div className="ring-[0_0_0_1px_hsl(var(--primary)/0.1)]" />',
  ].join("\n"), "fixture.tsx");
  assert.deepEqual(findings.map(({ category, occurrence }) => ({ category, occurrence })), [
    { category: "arbitrary-tailwind-color", occurrence: "shadow-[0_10px_30px_rgba(0,0,0,0.08)]" },
    { category: "arbitrary-tailwind-color", occurrence: "ring-[0_0_0_2px_rgba(1,2,3,0.2)]" },
  ]);
});

test("inventário global não introduz finding novo nem permite compensação entre módulos", () => {
  const result = scanRepository();
  assert.equal(result.clockfyDefinitionPresent, false, "a paleta paralela clockfy foi reintroduzida");
  assert.deepEqual(result.clockfyReferences, [], "há referências clockfy em fontes de produto");
  assert.equal(colorDebtBaseline.baselineCommit, "532f0e5735d45e13581e67c75e61dbf63b9e8e20");
  assert.equal(colorDebtBaseline.findings, 204);
  assert.equal(colorDebtBaseline.occurrences.reduce((total, [, , , , count]) => total + count, 0), colorDebtBaseline.findings);
  assertFindingsWithinBaseline(result.violations, colorDebtBaseline.occurrences);

  const remaining = result.violations.map(({ file, category, occurrence }) => ({ file, category, occurrence }));
  assert.deepEqual(remaining, [
    { file: "components/ui/sheet.tsx", category: "fixed-tailwind-palette-class", occurrence: "bg-black/80" },
    { file: "shared/layout/workspace-shell.tsx", category: "fixed-tailwind-palette-class", occurrence: "bg-black/50" },
    { file: "shared/ui/alert-dialog.tsx", category: "fixed-tailwind-palette-class", occurrence: "bg-black/50" },
  ]);
});

test("a baseline mantém a identidade do finding após deslocação de linha e rejeita novo contexto", () => {
  const initial = [{ file: "fixture.tsx", line: 2, category: "fixed-tailwind-palette-class", occurrence: "bg-red-500", purpose: '<div className="bg-red-500" />' }];
  const shifted = [{ ...initial[0], line: 80 }];
  const baseline = [...findingIdentityCounts(initial)].map(([identity, count]) => [...JSON.parse(identity), count]);
  assert.doesNotThrow(() => assertFindingsWithinBaseline(shifted, baseline));
  assert.throws(() => assertFindingsWithinBaseline([
    { ...initial[0], file: "another-module.tsx", purpose: '<section className="bg-red-500" />' },
  ], baseline), /finding de cor novo ou deslocado/);
});

test("a apresentação de Clients permanece sem cores fixas e usa tokens semânticos", () => {
  const clientsFiles = fs.readdirSync(path.join(root, "domains/operations/clients"))
    .filter(file => file.endsWith(".tsx"))
    .map(file => `domains/operations/clients/${file}`);
  const remaining = scanRepository().violations.filter(item => item.file.startsWith("domains/operations/clients/"));
  assert.deepEqual(remaining, []);

  assert.ok(clientsFiles.length > 0, "nenhum ficheiro de apresentação de Clients foi verificado");
  const clientsPage = fs.readFileSync(path.join(root, "domains/operations/clients/clients-page.tsx"), "utf8");
  const clientsV1 = fs.readFileSync(path.join(root, "domains/operations/clients/clients-v1.tsx"), "utf8");
  const clientsCreate = fs.readFileSync(path.join(root, "domains/operations/clients/clients-create.tsx"), "utf8");
  const clientsDetails = fs.readFileSync(path.join(root, "domains/operations/clients/clients-details.tsx"), "utf8");
  const clientsForm = fs.readFileSync(path.join(root, "domains/operations/clients/clients-form-components.tsx"), "utf8");
  const clientsAddresses = fs.readFileSync(path.join(root, "domains/operations/clients/clients-v1-addresses.tsx"), "utf8");
  const clientsContacts = fs.readFileSync(path.join(root, "domains/operations/clients/clients-v1-contacts.tsx"), "utf8");

  assert.match(clientsPage, /client\.isActive\s*\?\s*"bg-success-soft text-success-soft-foreground"\s*:\s*"bg-destructive-soft text-destructive-soft-foreground"/);
  assert.match(clientsPage, /<PowerOff className="h-4 w-4 text-destructive"/);
  assert.match(clientsPage, /<Power className="h-4 w-4 text-success"/);
  assert.match(clientsPage, /<Trash2 className="h-4 w-4 text-destructive"/);
  assert.match(clientsV1, /active \? "bg-success-soft text-success-soft-foreground" : "bg-muted text-muted-foreground"/);
  assert.match(clientsV1, /<PowerOff className="h-4 w-4 text-destructive"/);
  assert.match(clientsV1, /<Power className="h-4 w-4 text-success"/);
  assert.match(clientsV1, /<Trash2 className="h-4 w-4 text-destructive"/);
  assert.match(clientsCreate, /bg-success-soft text-success-soft-foreground/);
  assert.match(clientsCreate, /<PowerOff className="h-4 w-4 text-destructive"/);
  assert.match(clientsCreate, /<Power className="h-4 w-4 text-success"/);
  assert.match(clientsCreate, /<Trash2 className="h-4 w-4 text-destructive"/);
  assert.match(clientsDetails, /bg-success-soft text-success-soft-foreground/);
  assert.match(clientsDetails, /bg-destructive-soft text-destructive-soft-foreground/);
  assert.match(clientsDetails, /border-destructive\/40 bg-card text-destructive hover:bg-destructive-soft/);
  assert.match(clientsDetails, /border-success\/40 bg-card text-success hover:bg-success-soft/);
  assert.match(clientsForm, /border-destructive focus-visible:border-destructive focus-visible:ring-destructive\/55/);
  assert.match(clientsForm, /text-xs text-destructive/);
  assert.match(clientsAddresses, /address\.isActive \? "bg-success-soft text-success-soft-foreground" : "bg-muted text-muted-foreground"/);
  assert.match(clientsContacts, /bg-success-soft text-success-soft-foreground/);
  assert.match(clientsContacts, /bg-destructive-soft text-destructive-soft-foreground/);
});

test("Dashboard e Autenticação permanecem sem cores fixas e consomem tokens globais", () => {
  const roots = ["domains/workspace/dashboard", "platform/auth"];
  const collectPresentationFiles = (directory) => fs.readdirSync(path.join(root, directory), { withFileTypes: true })
    .flatMap((entry) => {
      const relativePath = `${directory}/${entry.name}`;
      if (entry.isDirectory()) return collectPresentationFiles(relativePath);
      return /\.(tsx|jsx|css)$/.test(entry.name) ? [relativePath] : [];
    });
  const files = roots.flatMap(collectPresentationFiles);
  const remaining = scanRepository().violations.filter(item => roots.some(directory => item.file.startsWith(`${directory}/`)));
  assert.deepEqual(remaining, []);
  assert.ok(files.length > 0, "nenhum ficheiro de Dashboard/Autenticação foi verificado");
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(source, /(?:rgba?\s*\(|#[\da-f]{3,8}\b)/i, `${file} contém valor de cor literal`);
  }

  const dashboardInsights = fs.readFileSync(path.join(root, "domains/workspace/dashboard/dashboard-insights.tsx"), "utf8");
  const dashboardHome = fs.readFileSync(path.join(root, "domains/workspace/dashboard/gerit-dashboard-home.tsx"), "utf8");
  const loginScreen = fs.readFileSync(path.join(root, "platform/auth/login-screen.tsx"), "utf8");
  const loginVisualPanel = fs.readFileSync(path.join(root, "platform/auth/login-visual-panel.tsx"), "utf8");
  assert.match(dashboardInsights, /border-border bg-card/);
  assert.match(dashboardInsights, /text-info/);
  assert.match(dashboardInsights, /bg-secondary .*text-secondary-foreground/);
  assert.match(dashboardInsights, /bg-muted/);
  assert.match(dashboardHome, /bg-primary text-primary-foreground/);
  assert.match(dashboardHome, /hsl\(var\(--primary\)\/0\.9\)/);
  assert.match(loginScreen, /hsl\(var\(--accent\)\/0\.22\)/);
  assert.match(loginScreen, /hsl\(var\(--background\)\/0\.70\)/);
  assert.match(loginScreen, /border-border/);
  assert.match(loginScreen, /bg-foreground\/10/);
  assert.match(loginScreen, /text-foreground/);
  assert.match(loginVisualPanel, /hsl\(var\(--background\)\/0\.18\)/);
  assert.match(loginVisualPanel, /text-foreground\/80/);
});
test("Tailwind mantém apenas mapeamentos semânticos, sem cores literais próprias", () => {
  const tailwind = fs.readFileSync(path.join(root, "tailwind.config.js"), "utf8");
  assert.deepEqual(scanText(tailwind, "tailwind.config.js"), []);
});
