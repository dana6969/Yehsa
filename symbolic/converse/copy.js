// Conversation state already round-trips through JSON on disk. Older phone
// runtimes can lack structuredClone, including while editing saved memories.
export function copyConversation(value) {
  return typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}
