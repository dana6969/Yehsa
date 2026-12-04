// Web preview and node: public land cells and downloaded hunting units are kept in memory only
// (the Android app saves them in files; see hunt_layer_store.native.js).
import { createPublicLandCache } from "../../symbolic/hunt/public_land.js";

function memoryStore() {
  const map = new Map();
  return {
    async get(key) { return map.get(key) || null; },
    async put(key, entry) { map.set(key, entry); },
    async list() { return [...map.entries()].map(([key, v]) => ({ key, usedAt: v.usedAt || 0 })); },
    async remove(key) { map.delete(key); },
    async clear() { map.clear(); }
  };
}

export const publicLandStorage = memoryStore();
export const publicLandCache = createPublicLandCache(publicLandStorage);
export const gmuStorage = memoryStore();
export const huntLayersSupported = false;
