// Tree helpers for react-test-renderer. Native modules are swapped by test_resolve_hook.mjs.
import React from "react";

// Background indexing and party ticks keep the phone alive on purpose. In a test they must not
// hold the process open after the screen is gone.
for (const name of ["setTimeout", "setInterval"]) {
  const orig = global[name];
  global[name] = function patched(fn, ms, ...rest) {
    const stack = new Error(name).stack;
    const timer = orig(fn, ms, ...rest);
    if (/\/agent\/repos\/Yehsa\/(src|symbolic)\//.test(stack)) timer.unref?.();
    return timer;
  };
}

export function textOf(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  return textOf(node.children);
}

export function findByLabel(root, label) {
  return root.findAll((node) => node.props?.accessibilityLabel === label || (typeof node.props?.accessibilityLabel === "string" && node.props.accessibilityLabel.startsWith(label)));
}

export async function flush() {
  const { act } = await import("react-test-renderer");
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
}

void React;
