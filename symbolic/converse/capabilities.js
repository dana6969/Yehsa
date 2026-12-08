// What this process can actually report. Function ids come from ASK_FUNCTIONS.
// Fields that the caller did not pass are "not reported", never invented.
// Consciousness and emotions are absent from the registry on purpose.

import { ASK_FUNCTIONS } from "../ask_tools.js";
import { DEFAULT_LIMITS } from "./limits.js";
import { clip } from "./text.js";

export function buildRegistry(snapshot = {}) {
  const functions = ASK_FUNCTIONS.map((item) => ({
    id: item.id,
    example: item.single,
    handler: item.singleHandler
  }));
  return {
    functions,
    resources: snapshot.resources || [],
    models: {
      loaded: snapshot.models?.loaded || [],
      bundled: snapshot.models?.bundled || [],
      enabledProvider: snapshot.models?.enabledProvider || null
    },
    sensors: snapshot.sensors || {},
    connectivity: connectivityFrom(snapshot.connectivity),
    permissions: snapshot.permissions || {},
    limits: snapshot.limits || { ...DEFAULT_LIMITS },
    tasks: snapshot.tasks || [],
    errors: snapshot.errors || [],
    unavailable: [
      "cloud inference on the Ask path",
      "consciousness",
      "emotions of its own",
      "a completed action that is not in the task or error record",
      ...(snapshot.unavailable || [])
    ]
  };
}

function connectivityFrom(input = {}) {
  const lookUpEnabled = input.lookUpEnabled === true;
  const networkOnAsk = input.networkOnAsk === true || input.lastRoute === "network";
  const askPath = input.askPath
    || (networkOnAsk ? "network" : lookUpEnabled ? "offline until a missed question is looked up" : "offline");
  return { askPath, networkOnAsk, lookUpEnabled, lastRoute: input.lastRoute || null };
}

export function answerSelf(question, registry) {
  const q = String(question || "").toLowerCase();
  const reg = registry || buildRegistry();
  if (/\b(conscious|sentient|have feelings|do you feel|are you alive)\b/.test(q)) {
    return "I have no record of consciousness or of an emotion of my own. I am the Yehsa program on this phone. Feeling words in what you type can be read; that reading is not a feeling of mine.";
  }
  if (/\bwhat functions\b|\bwhat can you run\b|\bwhich functions\b/.test(q)) {
    const ids = reg.functions.map((item) => item.id);
    return ids.length
      ? `Functions recorded for Ask: ${ids.join(", ")}.`
      : "No function list is loaded in this registry.";
  }
  if (/\bmodels?\b/.test(q) && /\b(loaded|running|on)\b/.test(q)) {
    const loaded = reg.models.loaded;
    const bundled = reg.models.bundled;
    const provider = reg.models.enabledProvider;
    const parts = [];
    parts.push(loaded.length ? `Loaded models: ${loaded.join(", ")}.` : "No neural model is recorded as loaded right now.");
    if (bundled.length) parts.push(`Bundled on this install: ${bundled.join(", ")}.`);
    parts.push(provider ? `An optional provider is enabled: ${provider}. It is not used unless you approve a send.` : "No optional model provider is enabled.");
    return parts.join(" ");
  }
  if (/\bonline\b|\bnetwork\b|\boffline\b/.test(q)) {
    const look = reg.connectivity.lookUpEnabled ? "Look up live is switched on." : "Look up live is off.";
    return `Ask does not use the network. ${look}`;
  }
  if (/\b(did you send|did you call|did you delete|did you save)\b/.test(q)) {
    if (!reg.tasks.length) return "I have no record of a completed send, call, delete, or save in the current task list.";
    return `Recorded tasks: ${reg.tasks.map((task) => clip(String(task), 80)).join("; ")}.`;
  }
  if (/\berrors?\b/.test(q)) {
    return reg.errors.length ? `Recorded errors: ${reg.errors.map(String).join("; ")}.` : "No error is recorded in this snapshot.";
  }
  if (/\bunavailable\b|\bcan't you\b|\bcan you not\b|\bwhat can't\b/.test(q)) {
    return `Unavailable, from the registry: ${reg.unavailable.join("; ")}.`;
  }
  if (/\barchitecture\b|\byour state\b|\bsensors?\b|\bpermissions?\b/.test(q)) {
    const sensors = Object.keys(reg.sensors).length
      ? Object.entries(reg.sensors).map(([key, value]) => `${key}: ${value}`).join(", ")
      : "no sensor reading was passed in";
    const perms = Object.keys(reg.permissions).length
      ? Object.entries(reg.permissions).map(([key, value]) => `${key} ${value ? "on" : "off"}`).join(", ")
      : "no permission map was passed in";
    return `Ask path: ${reg.connectivity.askPath}. Sensors: ${sensors}. Permissions: ${perms}. Reasoning limits include depth ${reg.limits.depth}, passes ${reg.limits.passes}, time ${reg.limits.timeMs} ms.`;
  }
  return null;
}
