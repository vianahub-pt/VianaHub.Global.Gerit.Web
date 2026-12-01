import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sourceDirectories = ["app", "components", "core", "domains", "hooks", "lib", "pages", "platform", "public", "shared", "src"];
const sourceExtensions = new Set([".css", ".js", ".jsx", ".mjs", ".mts", ".svg", ".ts", ".tsx"]);
const centralSources = new Set(["app/globals.css", "tailwind.config.js"]);
const utilityPrefixes = "bg|text|border|ring|ring-offset|outline|shadow|fill|stroke|decoration|accent|caret|divide|from|via|to|placeholder";
const fixedPalette = new RegExp(
  `(?:^|[\\s\\"'\x60=:])((?:${utilityPrefixes})-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:\\d{2,3}))(?:\\/\\d{1,3})?)`,
  "g",
);
const arbitraryColor = new RegExp(
  `(?:^|[\\s\\"'\x60=:])((?:${utilityPrefixes})-\\[(?:#[\\da-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\\([^\\]]+\\)|(?:white|black|transparent))\\])`,
  "g",
);
const arbitraryEmbeddedColor = new RegExp(`(?:^|[\\s\"'=:])((?:${utilityPrefixes})-\\[[^\\]]*(?:#[\\da-fA-F]{3,8}\\b|(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\\(\\s*(?!var\\s*\\()[^\\]]+\\))[^\\]]*\\])`, "g");
const literalColor = /#[\da-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\s*\([^)]*\)/gi;
const cssNamedColors = [
  "aliceblue", "antiquewhite", "aqua", "aquamarine", "azure", "beige", "bisque", "black", "blanchedalmond", "blue", "blueviolet", "brown", "burlywood", "cadetblue", "chartreuse", "chocolate", "coral", "cornflowerblue", "cornsilk", "crimson", "cyan", "darkblue", "darkcyan", "darkgoldenrod", "darkgray", "darkgrey", "darkgreen", "darkkhaki", "darkmagenta", "darkolivegreen", "darkorange", "darkorchid", "darkred", "darksalmon", "darkseagreen", "darkslateblue", "darkslategray", "darkslategrey", "darkturquoise", "darkviolet", "deeppink", "deepskyblue", "dimgray", "dimgrey", "dodgerblue", "firebrick", "floralwhite", "forestgreen", "fuchsia", "gainsboro", "ghostwhite", "gold", "goldenrod", "gray", "green", "greenyellow", "grey", "honeydew", "hotpink", "indianred", "indigo", "ivory", "khaki", "lavender", "lavenderblush", "lawngreen", "lemonchiffon", "lightblue", "lightcoral", "lightcyan", "lightgoldenrodyellow", "lightgray", "lightgrey", "lightgreen", "lightpink", "lightsalmon", "lightseagreen", "lightskyblue", "lightslategray", "lightslategrey", "lightsteelblue", "lightyellow", "lime", "limegreen", "linen", "magenta", "maroon", "mediumaquamarine", "mediumblue", "mediumorchid", "mediumpurple", "mediumseagreen", "mediumslateblue", "mediumspringgreen", "mediumturquoise", "mediumvioletred", "midnightblue", "mintcream", "mistyrose", "moccasin", "navajowhite", "navy", "oldlace", "olive", "olivedrab", "orange", "orangered", "orchid", "palegoldenrod", "palegreen", "paleturquoise", "palevioletred", "papayawhip", "peachpuff", "peru", "pink", "plum", "powderblue", "purple", "rebeccapurple", "red", "rosybrown", "royalblue", "saddlebrown", "salmon", "sandybrown", "seagreen", "seashell", "sienna", "silver", "skyblue", "slateblue", "slategray", "slategrey", "snow", "springgreen", "steelblue", "tan", "teal", "thistle", "tomato", "turquoise", "violet", "wheat", "white", "whitesmoke", "yellow", "yellowgreen",
].join("|");
const styleColorProperty = new RegExp(`\\b(?:color|background(?:-color|Color)?|border(?:-(?:top|right|bottom|left))?-color|border(?:(?:Top|Right|Bottom|Left))?Color|outline(?:-color|Color)|fill|stroke)\\s*:\\s*['\"]?(${cssNamedColors})['\"]?\\b`, "gi");
const svgColorAttribute = new RegExp(`\\b(?:fill|stroke)\\s*=\\s*['\"](${cssNamedColors})['\"]`, "gi");

function preserveLines(value) {
  return value.replace(/[^\n]/g, " ");
}

export function removeComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, match => preserveLines(match))
    .replace(/(^|[^:])\/\/[^\r\n]*/gm, (match, prefix) => prefix + preserveLines(match.slice(prefix.length)));
}

function lineAt(source, index) {
  return source.slice(0, index).split("\n").length;
}

function sourceLine(source, line) {
  return source.split("\n")[line - 1]?.trim() ?? "";
}

function tokenSuggestion(value, category) {
  const colorFamily = value.match(/\b(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)\b/i)?.[1]?.toLowerCase();
  const utility = value.match(/\b(bg|text|border|ring|outline|fill|stroke|shadow|from|via|to)-/i)?.[1]?.toLowerCase();
  if (["red", "rose", "pink", "fuchsia"].includes(colorFamily)) return "destructive (validar significado)";
  if (["green", "emerald", "lime"].includes(colorFamily)) return "success (validar significado)";
  if (["amber", "yellow", "orange"].includes(colorFamily)) return "warning (validar significado)";
  if (["blue", "sky", "cyan", "teal"].includes(colorFamily)) return "primary ou info (rever intenção)";
  if (["slate", "gray", "zinc", "neutral", "stone"].includes(colorFamily)) {
    if (utility === "border" || utility === "ring" || utility === "outline") return "border ou ring";
    if (utility === "text") return "foreground ou muted-foreground";
    return "background, card, surface ou muted";
  }
  if (category === "named-css-color") return "rever intenção e escolher token semântico existente";
  return "rever intenção e escolher token semântico existente";
}

export function scanText(source, relativePath) {
  const clean = removeComments(source);
  const occurrences = [];
  const occupied = [];
  const isBrandArtwork = /^public\/logo\/.*\.svg$/i.test(relativePath.replaceAll("\\", "/"));
  const add = (index, value, category) => {
    const line = lineAt(clean, index);
    occurrences.push({
      file: relativePath.replaceAll("\\", "/"),
      line,
      category,
      occurrence: value,
      purpose: sourceLine(clean, line),
      suggestedToken: tokenSuggestion(value, category),
    });
  };

  for (const match of clean.matchAll(arbitraryColor)) {
    const value = match[1];
    const index = match.index + match[0].indexOf(value);
    occupied.push([index, index + value.length]);
    add(index, value, "arbitrary-tailwind-color");
  }
  for (const match of clean.matchAll(arbitraryEmbeddedColor)) {
    const value = match[1];
    const index = match.index + match[0].indexOf(value);
    if (occupied.some(([start, end]) => index >= start && index < end)) continue;
    occupied.push([index, index + value.length]);
    add(index, value, "arbitrary-tailwind-color");
  }
  for (const match of clean.matchAll(fixedPalette)) {
    const value = match[1];
    const index = match.index + match[0].indexOf(value);
    if (occupied.some(([start, end]) => index >= start && index < end)) continue;
    add(index, value, "fixed-tailwind-palette-class");
  }
  for (const match of clean.matchAll(literalColor)) {
    const value = match[0];
    const index = match.index;
    if (/^(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)\s*\(\s*var\s*\(/i.test(value)) continue;
    if (occupied.some(([start, end]) => index >= start && index < end)) continue;
    add(index, value, isBrandArtwork ? "static-brand-artwork-color" : "literal-color-value");
  }
  for (const pattern of [styleColorProperty, svgColorAttribute]) {
    for (const match of clean.matchAll(pattern)) {
      add(match.index, match[0], isBrandArtwork ? "static-brand-artwork-color" : "named-css-color");
    }
  }
  return occurrences.sort((left, right) => left.line - right.line || left.category.localeCompare(right.category));
}

function walk(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return walk(fullPath);
    return sourceExtensions.has(path.extname(entry.name).toLowerCase()) ? [fullPath] : [];
  });
}

function countCentralDefinitions() {
  const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
  return css.split("\n").filter(line => /^\s*--[\w-]+\s*:\s*(?:#[\da-fA-F]{3,8}\b|(?:[\d.]+\s+){1,2}[\d.]+%)/.test(line)).length;
}

export function scanRepository(repositoryRoot = root) {
  const files = sourceDirectories.flatMap(directory => walk(path.join(repositoryRoot, directory)));
  const findings = [];
  const clockfyReferences = [];
  for (const file of files) {
    const relative = path.relative(repositoryRoot, file).replaceAll("\\", "/");
    const source = fs.readFileSync(file, "utf8");
    source.split("\n").forEach((line, index) => {
      if (/clockfy/i.test(line)) clockfyReferences.push({ file: relative, line: index + 1 });
    });
    if (!centralSources.has(relative)) findings.push(...scanText(source, relative));
  }
  const violations = findings.filter(item => item.category !== "static-brand-artwork-color");
  const brandArtworkColors = findings.filter(item => item.category === "static-brand-artwork-color");
  return {
    scannedFiles: files.length,
    centralDefinitionCount: countCentralDefinitions(),
    findings,
    violations,
    brandArtworkColors,
    clockfyReferences,
    clockfyDefinitionPresent: /\bclockfy\s*:/.test(fs.readFileSync(path.join(repositoryRoot, "tailwind.config.js"), "utf8")),
  };
}

export function summarize(violations) {
  const byCategory = {};
  const byModule = {};
  for (const item of violations) {
    byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
    const parts = item.file.split("/");
    const moduleDepth = parts[0] === "domains" ? 3 : ["platform", "shared"].includes(parts[0]) ? 2 : 1;
    const modulePath = parts.slice(0, moduleDepth).join("/") || "root";
    byModule[modulePath] = (byModule[modulePath] ?? 0) + 1;
  }
  return { total: violations.length, byCategory, byModule };
}

function createReport(result) {
  const summary = summarize(result.violations);
  const allSummary = summarize(result.findings);
  const allRows = result.findings.map(item =>
    `| ${item.file} | ${item.line} | ${item.category} | ${item.occurrence.replaceAll("|", "\\|")} | ${item.suggestedToken} |`,
  );
  return [
    "# Auditoria de cores — violações fora das fontes centrais",
    "",
    `Ficheiros de UI/configuração relacionados examinados: ${result.scannedFiles}. Valores de tokens centrais em globals.css: ${result.centralDefinitionCount}. Violações de estilos externas: ${summary.total}. Cores em SVGs de logótipo (arte de marca, fora do gate de estilos): ${result.brandArtworkColors.length}. Total externo inventariado: ${result.findings.length}.`,
    "",
    "## Distribuição por categoria",
    "",
    ...Object.entries(allSummary.byCategory).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `- ${key}: ${value}`),
    "",
    "## Distribuição por módulo",
    "",
    ...Object.entries(allSummary.byModule).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `- ${key}: ${value}`),
    "",
    "## Todas as ocorrências e destino semântico sugerido",
    "",
    "| Ficheiro | Linha | Categoria | Ocorrência | Destino a validar |",
    "|---|---:|---|---|---|",
    ...allRows,
    "",
    "Os destinos são sugestões de análise, não migrações automáticas; a intenção visual deve ser confirmada antes de cada migração.",
    "",
  ].join("\n");
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = scanRepository();
  const summary = summarize(result.violations);
  const reportOption = process.argv.indexOf("--report");
  if (reportOption !== -1 && process.argv[reportOption + 1]) {
    const reportPath = path.resolve(process.argv[reportOption + 1]);
    fs.writeFileSync(reportPath, createReport(result), "utf8");
    console.log(`Inventário detalhado: ${reportPath}`);
  }
  console.log(JSON.stringify({
    scannedFiles: result.scannedFiles,
    centralColorDefinitions: result.centralDefinitionCount,
    outsideCentralViolations: summary.total,
    brandArtworkColors: result.brandArtworkColors.length,
    totalOutsideCentralOccurrences: result.findings.length,
    byCategory: summary.byCategory,
    byModule: summary.byModule,
    clockfyDefinitionPresent: result.clockfyDefinitionPresent,
    clockfyReferences: result.clockfyReferences.length,
  }, null, 2));
}
