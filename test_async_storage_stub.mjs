const memory = new Map();
const storage = {
  async getItem(key) { return memory.has(key) ? memory.get(key) : null; },
  async setItem(key, value) { memory.set(key, String(value)); },
  async removeItem(key) { memory.delete(key); },
  async multiGet(keys) { return keys.map((key) => [key, memory.has(key) ? memory.get(key) : null]); },
  async clear() { memory.clear(); }
};
export default storage;
