import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(path, "utf8");
const input = read("shared/ui/input.tsx");
const select = read("shared/ui/select.tsx");
const textarea = read("shared/ui/textarea.tsx");
const toggle = read("shared/ui/hub-switch.tsx");
const tabs = read("shared/ui/hub-tabs.tsx");
const alertDialog = read("shared/ui/alert-dialog.tsx");
const client = read("domains/operations/clients/clients-v1.tsx");
const legacyClientFields = read("domains/operations/clients/clients-form-components.tsx");
const preferences = read("domains/identity/preferences/user-preferences-page.tsx");
const remainingTextareaPages = [
  "domains/operations/teams/team-form-page.tsx",
  "domains/operations/roles/role-form-page.tsx",
  "domains/operations/actions/action-form-page.tsx",
  "domains/operations/equipment-types/equipment-type-form-page.tsx",
  "domains/operations/resources/resource-form-page.tsx",
].map(read);
const barrel = read("shared/ui/index.ts");
const sidebar = read("components/ui/sidebar.tsx");

test("sidebar skeleton rendering stays deterministic and hydration-safe", () => {
  assert.match(sidebar, /const width = "70%"/);
  assert.doesNotMatch(sidebar, /Math\.random\(\)/);
});

test("shared field components expose consistent tokens and HubSelect is public", () => {
  for (const token of ["h-12", "rounded-[12px]", "border-input", "bg-card", "px-4", "text-sm", "text-foreground", "focus-visible:ring-2", "disabled:opacity-50"]) assert.ok(input.includes(token), `Input missing ${token}`);
  assert.match(barrel, /export \{ HubSelect \} from "@\/shared\/ui\/hub-select"/);
  assert.doesNotMatch(barrel, /NativeSelect|SelectTrigger|SelectContent|SelectItem/);
  for (const token of ["h-12", "rounded-[12px]", "border-input", "bg-card", "px-4", "text-sm", "text-foreground", "focus-visible:ring-2", "disabled:opacity-50"]) {
    assert.ok(select.includes(token), `Radix Select controls missing ${token}`);
  }
  assert.match(select, /data-\[state=checked\]:bg-primary\/10 data-\[state=checked\]:text-foreground/);
});

test("Input keeps its dimensions and shared token states without changing native props", () => {
  assert.match(input, /InputHTMLAttributes<HTMLInputElement>/);
  assert.match(input, /controlClasses = cn\([\s\S]*?fieldControlClasses\)/);
  assert.match(input, /<input[\s\S]*?className=\{cn\(controlClasses, className\)\}[\s\S]*?ref=\{ref\}[\s\S]*?\{\.\.\.props\}/);
  for (const token of ["h-12", "px-4", "py-2", "border-input", "bg-card", "text-foreground", "focus-visible:ring-2 focus-visible:ring-ring", "aria-[invalid=true]:border-destructive", "disabled:cursor-not-allowed disabled:opacity-50", "read-only:bg-muted read-only:text-muted-foreground"]) {
    assert.ok(input.includes(token), `Input missing ${token}`);
  }
});

test("Textarea composes shared states explicitly with native props and multiline defaults", () => {
  assert.match(textarea, /TextareaHTMLAttributes<HTMLTextAreaElement>/);
  assert.match(textarea, /cn\([\s\S]*?"block min-h-24 py-3 resize-y",[\s\S]*?fieldControlClasses,[\s\S]*?className/);
  assert.match(textarea, /ref=\{ref\}[\s\S]*?\{\.\.\.props\}/);
  assert.doesNotMatch(textarea, /\.replace\(/);
  for (const token of ["border-destructive", "focus-visible:ring-2 focus-visible:ring-ring", "disabled:cursor-not-allowed disabled:opacity-50", "read-only:bg-muted read-only:text-muted-foreground"]) {
    assert.ok(input.includes(token), `Shared field state missing ${token}`);
  }
});

test("Operations consumers retain the shared multiline field and configured heights", () => {
  for (const page of remainingTextareaPages) {
    assert.match(page, /import \{ Textarea \} from "@\/shared\/ui\/textarea"/);
    assert.match(page, /<Textarea[\s\S]*?rows=\{3\}/);
    assert.doesNotMatch(page, /<textarea/);
  }
  assert.match(remainingTextareaPages[1], /className="h-20 min-h-\[80px\] resize-y px-4"/);
  assert.match(remainingTextareaPages[3], /className="h-20 min-h-\[80px\] resize-y px-4"/);
  assert.match(remainingTextareaPages[4], /className="min-h-24 resize-y"/);
  assert.match(client, /className="min-h-32 resize-y"/);
});

test("HubSwitch exposes a controlled accessible boolean with visible focus and on/off styling", () => {
  assert.match(toggle, /checked: boolean/);
  assert.match(toggle, /onCheckedChange: \(checked: boolean\) => void/);
  assert.match(toggle, /role="switch"/);
  assert.match(toggle, /aria-checked=\{checked\}/);
  assert.match(toggle, /onCheckedChange\(event\.currentTarget\.checked\)/);
  assert.match(toggle, /peer-focus-visible:ring-2/);
  assert.match(toggle, /checked \? "bg-primary" : "bg-muted"/);
  assert.match(toggle, /checked && "translate-x-5"/);
  assert.match(toggle, /peer-disabled:opacity-50|disabled && "cursor-not-allowed opacity-50"/);
  assert.match(barrel, /HubSwitch/);
});

test("HubSwitch supports localized optional labels and a visible clickable input target", () => {
  assert.match(toggle, /label\?: React\.ReactNode/);
  assert.match(toggle, /checkedLabel\?: React\.ReactNode/);
  assert.match(toggle, /uncheckedLabel\?: React\.ReactNode/);
  assert.match(toggle, /useTranslation/);
  assert.match(toggle, /t\("common\.yes"\)/);
  assert.match(toggle, /t\("common\.no"\)/);
  assert.match(toggle, /htmlFor=\{inputId\}/);
  assert.match(toggle, /aria-labelledby/);
  assert.match(toggle, /absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0/);
  assert.match(toggle, /pointer-events-none/);
});

test("Preferences keeps callbacks and shared tabs/switch", () => {
  assert.match(preferences, /HubSelect, HubSwitch, HubTabs/);
  assert.match(preferences, /value=\{value\}[\s\S]*?onValueChange=\{onChange\}[\s\S]*?options=\{options\}/);
  assert.match(preferences, /<HubSwitch/);
  assert.match(preferences, /preferences\.toggleEmailNotification\(item\.key\)/);
  assert.match(preferences, /preferences\.setActiveTab\(tabId\)/);
  assert.match(tabs, /role="tablist"/);
  assert.match(tabs, /role="tab"/);
  assert.match(tabs, /aria-selected=\{isActive\}/);
  assert.match(tabs, /border-b-2 border-transparent/);
  assert.match(tabs, /ArrowRight/);
  assert.match(tabs, /ArrowLeft/);
  assert.match(tabs, /event\.key === "Home"/);
  assert.match(tabs, /event\.key === "End"/);
  assert.match(tabs, /tabRefs\.current\.get\(next\.id\)\?\.focus\(\)/);
  assert.match(tabs, /aria-disabled=\{tab\.disabled \|\| undefined\}/);
  assert.match(client, /<HubTabs<ClientTab>/);
  assert.match(preferences, /<HubTabs/);
});

test("Preferences tab navigation keeps the controlled state callback", () => {
  assert.match(preferences, /activeTab=\{preferences\.state\.activeTab\}/);
  assert.match(preferences, /preferences\.setActiveTab\(tabId\)/);
  assert.match(preferences, /preferences-tabs-tab-\$\{preferences\.state\.activeTab\}/);
});

test("Client V1 and legacy Client fields both use HubSelect and preserve callbacks", () => {
  assert.match(client, /HubImage, HubSelect, HubSwitch, HubTabs/);
  assert.match(client, /<HubSelect[\s\S]*?onValueChange=\{onChange\}[\s\S]*?required=\{required\}/);
  assert.match(legacyClientFields, /import \{ HubSelect \} from "@\/shared\/ui"/);
  assert.match(legacyClientFields, /<HubSelect[\s\S]*?onValueChange=\{onChange\}[\s\S]*?options=\{options\}/);
  assert.doesNotMatch(client, /NativeSelect|<select/);
  assert.doesNotMatch(legacyClientFields, /SelectTrigger|SelectContent|SelectItem|<select/);
  assert.match(client, /<HubSwitch[\s\S]*?checked=\{values\.isCellPhoneWhatsapp\}[\s\S]*?onCheckedChange=\{\(checked\) => updateValue\("isCellPhoneWhatsapp", checked\)\}/);
  assert.match(client, /values\.isCellPhoneWhatsapp \? "common\.yes" : "common\.no"/);
  assert.doesNotMatch(client, /data-testid="client-whatsapp" type="checkbox"/);
  const toggleField = legacyClientFields.split("/* ---------- Form field component ---------- */")[0];
  assert.match(toggleField, /<HubSwitch[\s\S]*?checked=\{checked\}[\s\S]*?onCheckedChange=\{onChange\}/);
  assert.ok(toggleField.includes('aria-labelledby={labelId + " " + valueId}'));
  assert.ok(toggleField.includes("{checked ? onLabel : offLabel}"));
});

test("AlertDialog keeps safe viewport gutters on narrow screens", () => {
  assert.match(alertDialog, /w-\[calc\(100%-2rem\)\] max-w-lg/);
});

test("AlertDialog action and cancel controls expose semantic visible keyboard focus", () => {
  const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";
  assert.equal(alertDialog.split(focusRing).length - 1, 2);
});
