import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../src/app.js", import.meta.url), "utf8")
  .split(/try\s*\{\s*window\.app\s*=/)[0]
  .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?/gm, "");
function element(extra = {}) {
  return Object.assign(
    {
      handlers: {},
      style: {},
      attrs: {},
      addEventListener(type, fn) {
        this.handlers[type] = fn;
      },
      setAttribute(key, value) {
        this.attrs[key] = value;
      },
    },
    extra,
  );
}
function setup() {
  const cards = Array.from({ length: 7 }, (_, i) => {
    const trigger = element({
      textContent: `Panel ${i + 1}`,
      focus() {
        this.focused = true;
      },
      getBoundingClientRect: () => ({ left: 850, bottom: 96 }),
    });
    const panel = element({
      visible: false,
      offsetWidth: 350,
      showPopover() {
        this.visible = true;
        this.handlers.toggle?.();
      },
      hidePopover() {
        this.visible = false;
        this.handlers.toggle?.();
      },
      matches() {
        return this.visible;
      },
    });
    return {
      open: true,
      dataset: { quickIndex: String(i + 1) },
      trigger,
      panel,
      querySelector(selector) {
        return selector === "summary" ? trigger : panel;
      },
    };
  });
  const ribbon = element({ querySelectorAll: () => cards });
  const document = element({ getElementById: () => ribbon });
  const window = element();
  const Application = runInNewContext(source + "\nApplication", {
    document,
    window,
    innerWidth: 1000,
    innerHeight: 700,
  });
  const app = Object.assign(Object.create(Application.prototype), {
    keys: new Set(["w"]),
  });
  app.setupQuickPanels();
  return { app, cards, ribbon, document, window };
}
test("all ribbon panels start closed; switching and repeated tab clicks leave at most one open", () => {
  const { app, cards } = setup();
  assert.ok(cards.every((card) => !card.open));
  for (let i = 1; i <= 7; i++) {
    app.openRibbonPanel(i);
    assert.equal(cards.filter((card) => card.open).length, 1);
    assert.equal(cards[i - 1].panel.visible, true);
    assert.equal(cards[i - 1].trigger.attrs["aria-expanded"], "true");
    assert.equal(cards[i - 1].panel.style.left, "642px");
  }
  assert.equal(app.keys.size, 0);
  const last = cards[6];
  last.trigger.handlers.pointerdown();
  // Simulate the browser light-dismiss before a pointer click reaches summary.
  last.panel.hidePopover();
  last.trigger.handlers.click({ detail: 1, preventDefault() {} });
  assert.ok(cards.every((card) => !card.open));
  last.trigger.handlers.click({ detail: 0, preventDefault() {} });
  assert.equal(last.open, true);
});
test("editing inside stays open; outside click and Escape close with consistent tab state", () => {
  const { app, cards, document } = setup();
  app.openRibbonPanel(3);
  document.handlers.pointerdown({ button: 0, target: { closest: () => true } });
  assert.equal(cards[2].open, true);
  document.handlers.pointerdown({ button: 0, target: { closest: () => null } });
  assert.ok(cards.every((card) => !card.open));
  app.openRibbonPanel(5);
  let prevented = false;
  document.handlers.keydown({
    key: "Escape",
    preventDefault() {
      prevented = true;
    },
    stopImmediatePropagation() {},
  });
  assert.equal(prevented, true);
  assert.equal(cards[4].trigger.focused, true);
  assert.ok(cards.every((card) => !card.open));
});
test("every original section has one menu body and all its controls are inside it", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const sections = [
    ...html.matchAll(
      /<details[^>]*data-quick-index="(\d)"[^>]*>([\s\S]*?)<\/details>/g,
    ),
  ];
  assert.equal(sections.length, 7);
  for (const [, index, body] of sections) {
    assert.match(body, new RegExp(`id="ribbon-panel-${index}"`));
    assert.equal((body.match(/class="ribbon-panel"/g) || []).length, 1);
    assert.match(body, /popover="auto"/);
    assert.doesNotMatch(
      body.split('class="ribbon-panel"')[0],
      /<(?:input|button|select)\b/,
    );
  }
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});
