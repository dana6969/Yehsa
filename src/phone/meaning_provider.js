// Web and test build: no on-device model, so the phone keeps the lexical path.
export function meaningSupported() {
  return false;
}

export async function prepareMeaning() {
  return null;
}

export async function embedNotes() {
  return null;
}

export async function embedForIndex() {
  return null;
}

export async function loadedScripture() {
  return null;
}

export function meaningState() {
  return { embedder: false, scripture: false };
}
