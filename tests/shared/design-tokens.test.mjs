import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
const tailwind = fs.readFileSync(path.join(root, "tailwind.config.js"), "utf8");

function themeTokens(theme) {
  const selector = theme === "dark" ? "\\.dark" : ":root";
  const match = css.match(new RegExp(selector + "\\s*\\{([\\s\\S]*?)\\n\\s*\\}", "m"));
  assert.ok(match, "missing CSS block for " + theme);
  const tokens = {};
  for (const declaration of match[1].matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    tokens[declaration[1]] = declaration[2].trim().split(/\s*\/\* /)[0].trim();
  }
  return tokens;
}

function hslToRgb(value) {
  const match = value.match(/^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/);
  assert.ok(match, "expected HSL token, got " + value);
  const h = Number(match[1]);
  const s = Number(match[2]) / 100;
  const l = Number(match[3]) / 100;
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - chroma / 2;
  let channels;
  if (h < 60) channels = [chroma, x, 0];
  else if (h < 120) channels = [x, chroma, 0];
  else if (h < 180) channels = [0, chroma, x];
  else if (h < 240) channels = [0, x, chroma];
  else if (h < 300) channels = [x, 0, chroma];
  else channels = [chroma, 0, x];
  return channels.map(channel => Math.round((channel + m) * 255));
}

function hex(value) {
  return "#" + hslToRgb(value).map(channel => channel.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function rgbFromHex(value) {
  const normalized = value.replace("#", "");
  return [0, 2, 4].map(offset => parseInt(normalized.slice(offset, offset + 2), 16));
}

function luminance(rgb) {
  const linear = rgb.map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground, background) {
  const values = [luminance(rgbFromHex(foreground)), luminance(rgbFromHex(background))].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

function color(tokens, name) {
  assert.ok(tokens[name], "missing --" + name);
  return hex(tokens[name]);
}

function expectContrast(tokens, foreground, background, minimum, description) {
  const ratio = contrast(color(tokens, foreground), color(tokens, background));
  assert.ok(ratio >= minimum, description + ": " + ratio.toFixed(2) + ":1 < " + minimum + ":1");
}

const expected = {
  light: {
    background: "#F0F2F4", foreground: "#243447", card: "#FFFFFF", "card-foreground": "#243447", surface: "#FFFFFF", "surface-foreground": "#243447",
    primary: "#22406B", "primary-foreground": "#FFFFFF", "primary-hover": "#1C3559",
    brand: "#22406B", "brand-foreground": "#FFFFFF",
    action: "#FF9F1C", "action-foreground": "#17202B", "action-hover": "#F58F0B",
    secondary: "#E6EDF5", muted: "#E6EDF5", "muted-foreground": "#596B82", border: "#CBD5E1",
    "sidebar-background": "#22406B", "sidebar-foreground": "#FFFFFF", "sidebar-muted-foreground": "#D5E0EF", "sidebar-submenu": "#192F50", "sidebar-accent": "#36547E",
    accent: "#04A6F1", "accent-foreground": "#0A0E10", ring: "#22406B", input: "#78838E",
    destructive: "#B91C1C", "destructive-foreground": "#FFFFFF", "destructive-soft": "#FEE2E2", "destructive-soft-foreground": "#991B1B",
    success: "#15803D", "success-foreground": "#FFFFFF", "success-soft": "#DCFCE7", "success-soft-foreground": "#166534",
    warning: "#B45309", "warning-foreground": "#FFFFFF", "warning-soft": "#FEF3C7", "warning-soft-foreground": "#92400E",
    info: "#0E7490", "info-foreground": "#FFFFFF", "info-soft": "#CFFAFE", "info-soft-foreground": "#155E75",
  },
  dark: {
    background: "#141C28", foreground: "#EDF2F9", card: "#202C3D", "card-foreground": "#EDF2F9", surface: "#202C3D", "surface-foreground": "#EDF2F9",
    primary: "#8DADD6", "primary-foreground": "#17202B", "primary-hover": "#9AB8DC",
    brand: "#22406B", "brand-foreground": "#FFFFFF",
    action: "#FF9F1C", "action-foreground": "#17202B", "action-hover": "#F58F0B",
    secondary: "#293D57", muted: "#293D57", "muted-foreground": "#B3C0D1", border: "#3B4D65",
    "sidebar-background": "#22406B", "sidebar-foreground": "#FFFFFF", "sidebar-muted-foreground": "#D5E0EF", "sidebar-submenu": "#192F50", "sidebar-accent": "#36547E",
    accent: "#04A6F1", "accent-foreground": "#0A0E10", ring: "#EDF2F9", input: "#859BB1",
    destructive: "#F87171", "destructive-foreground": "#450A0A", "destructive-soft": "#450A0A", "destructive-soft-foreground": "#FCA5A5",
    success: "#22C55E", "success-foreground": "#052E16", "success-soft": "#14532D", "success-soft-foreground": "#BBF7D0",
    warning: "#FBBF24", "warning-foreground": "#422006", "warning-soft": "#451A03", "warning-soft-foreground": "#FDE68A",
    info: "#22D3EE", "info-foreground": "#083344", "info-soft": "#083344", "info-soft-foreground": "#A5F3FC",
  },
};

for (const theme of ["light", "dark"]) {
  test(theme + ": tokens efetivos correspondem aos valores HEX aprovados", () => {
    const tokens = themeTokens(theme);
    for (const [name, expectedHex] of Object.entries(expected[theme])) {
      assert.equal(color(tokens, name), expectedHex, "--" + name + " em " + theme);
    }
  });

  test(theme + ": pares semânticos atingem contraste WCAG AA", () => {
    const tokens = themeTokens(theme);
    const pairs = [
      ["primary", "primary-foreground"], ["primary-hover", "primary-foreground"],
      ["brand", "brand-foreground"],
      ["action", "action-foreground"], ["action-hover", "action-foreground"],
      ["accent", "accent-foreground"], ["destructive", "destructive-foreground"],
      ["success", "success-foreground"], ["warning", "warning-foreground"], ["info", "info-foreground"],
      ["success-soft", "success-soft-foreground"], ["warning-soft", "warning-soft-foreground"],
      ["info-soft", "info-soft-foreground"], ["destructive-soft", "destructive-soft-foreground"],
    ];
    for (const [background, foreground] of pairs) {
      expectContrast(tokens, foreground, background, 4.5, theme + " " + background + "/" + foreground);
    }
    for (const surface of ["background", "card", "secondary"]) {
      expectContrast(tokens, "muted-foreground", surface, 4.5, theme + " muted-foreground/" + surface);
    }
    for (const surface of ["background", "card"]) {
      expectContrast(tokens, "primary", surface, 4.5, theme + " primary text/" + surface);
    }
    expectContrast(tokens, "sidebar-foreground", "sidebar-background", 4.5, theme + " sidebar text/background");
    expectContrast(tokens, "sidebar-muted-foreground", "sidebar-background", 4.5, theme + " sidebar muted text/background");
    expectContrast(tokens, "sidebar-foreground", "sidebar-submenu", 4.5, theme + " submenu text/background");
    expectContrast(tokens, "sidebar-muted-foreground", "sidebar-submenu", 4.5, theme + " submenu secondary text/background");
    expectContrast(tokens, "sidebar-accent-foreground", "sidebar-accent", 4.5, theme + " sidebar selected text/background");
    expectContrast(tokens, "sidebar-primary-foreground", "sidebar-primary", 4.5, theme + " sidebar action text/background");
    expectContrast(tokens, "sidebar-ring", "sidebar-background", 3, theme + " sidebar focus ring/background");
  });

  test(theme + ": bordas dos controlos e focus ring contrastam com as superfícies", () => {
    const tokens = themeTokens(theme);
    for (const surface of ["background", "card", "surface"]) {
      expectContrast(tokens, "input", surface, 3, theme + " input/" + surface);
      expectContrast(tokens, "ring", surface, 3, theme + " ring/" + surface);
    }
    expectContrast(tokens, "input", "muted", 3, theme + " HubSwitch thumb ring/muted track");
  });
}

test("Tailwind expõe tokens e controlos usam borda e focus ring integrais", () => {
  for (const token of ["primary-hover", "brand", "action", "action-hover", "sidebar-muted-foreground", "sidebar-submenu", "success-soft", "warning-soft", "info-soft", "destructive-soft"]) {
    assert.ok(tailwind.includes("'" + token + "'") || tailwind.includes(token + ":") || tailwind.includes('hslToken("' + token + '")'), "Tailwind não mapeia " + token);
  }
  for (const token of ["brand-foreground", "action-foreground", "success-foreground", "success-soft-foreground", "warning-foreground", "warning-soft-foreground", "info-foreground", "info-soft-foreground", "destructive-soft-foreground"]) {
    assert.ok(tailwind.includes("hslToken(\"" + token + "\")"), "Tailwind não mapeia " + token + " com suporte a alpha");
  }
  for (const file of ["shared/ui/input.tsx", "shared/ui/select.tsx", "shared/ui/hub-select.tsx"]) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(source, /border-input/, file + " usa --input nos controlos");
    assert.match(source, /focus-visible:ring-2 focus-visible:ring-ring/, file + " usa ring integral");
    assert.doesNotMatch(source, /ring-ring\/55/, file + " não deve atenuar o focus ring");
  }
});

test("Tailwind não expõe uma paleta paralela clockfy", () => {
  assert.doesNotMatch(tailwind, /\bclockfy\s*:/);
  assert.doesNotMatch(tailwind, /clockfy-/);
});

test("efeitos globais usam tokens e o thumb do scrollbar mantém contraste não textual", () => {
  assert.match(css, /box-shadow:\s*0 0 0 0 hsl\(var\(--primary\) \/ 0\.14\)/);
  assert.match(css, /html:not\(\.dark\) \.gerit-calendar-scrollbar\s*\{\s*scrollbar-color:\s*hsl\(var\(--input\)\) hsl\(var\(--muted\)\)/);
  assert.match(css, /html\.dark \.gerit-calendar-scrollbar\s*\{\s*scrollbar-color:\s*hsl\(var\(--input\)\) hsl\(var\(--muted\)\)/);
  for (const theme of ["light", "dark"]) {
    expectContrast(themeTokens(theme), "input", "muted", 3, theme + " scrollbar thumb/muted track");
  }
});

test("consumidores primary usam o token hover nomeado", () => {
  function walk(directory) {
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) return walk(full);
      return /\.(tsx|ts|jsx|js)$/.test(entry.name) ? [full] : [];
    });
  }
  const files = ["shared", "domains"].flatMap(directory => walk(path.join(root, directory)));
  for (const file of files) {
    assert.doesNotMatch(fs.readFileSync(file, "utf8"), /hover:bg-primary\/90/, path.relative(root, file));
  }
});
