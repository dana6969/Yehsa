// On-device meaning matcher for Android and iOS. Loads the bundled sentence-embedding model
// with onnxruntime-react-native the first time a question needs it, never at launch, and never
// on the symbol hot path. Everything stays on the phone; nothing is downloaded.
import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system";
import { createEmbedder, MODEL_INFO } from "../../symbolic/meaning/embedder.js";
import { base64ToBytes, unpackIndex } from "../../symbolic/meaning/int8_index.js";
import { meaningRoutesScripture, splitQuestion } from "../../symbolic/meaning/meaning_layer.js";
import notesIndex from "../../symbolic/meaning/notes_index.js";
import scriptureMeta from "../../symbolic/meaning/scripture_meta.js";
import { getVector, hasVector, putVector } from "../../symbolic/meaning/vector_cache.js";

const MODEL_ASSET = require("../../assets/meaning/bge-small-en-v1.5-int8.onnx");
const SCRIPTURE_ASSET = require("../../assets/meaning/scripture.i8");

let embedderPending = null;
let scripturePending = null;
let failed = false;
let scriptureLoaded = null;

/** Whether the meaning model and scripture rows were already loaded this session (for the speed test). */
export function meaningState() {
  return { embedder: Boolean(embedderPending), scripture: Boolean(scripturePending) };
}

export function meaningSupported() {
  return !failed;
}

function loadEmbedder() {
  if (!embedderPending) {
    embedderPending = (async () => {
      const ort = require("onnxruntime-react-native");
      const asset = Asset.fromModule(MODEL_ASSET);
      await asset.downloadAsync();
      const session = await ort.InferenceSession.create(asset.localUri || asset.uri);
      return createEmbedder({ ort, session });
    })().catch(() => {
      failed = true;
      return null;
    });
  }
  return embedderPending;
}

function loadScriptureRows(passages) {
  if (!scripturePending) {
    scripturePending = (async () => {
      const asset = Asset.fromModule(SCRIPTURE_ASSET);
      await asset.downloadAsync();
      const text = await FileSystem.readAsStringAsync(asset.localUri || asset.uri, { encoding: FileSystem.EncodingType.Base64 });
      return unpackIndex(base64ToBytes(text));
    })().catch(() => null);
  }
  return scripturePending.then((index) => {
    if (!index || !Array.isArray(passages) || index.rows !== passages.length || index.rows !== scriptureMeta.rows) return null;
    scriptureLoaded = passages;
    return { index, passages };
  });
}

function context(scripture) {
  return {
    index: notesIndex,
    queryVector: (text) => getVector(`q:${text}`),
    passageVector: (text) => getVector(`p:${text}`),
    scripture
  };
}

/** The scripture meaning rows if a question already loaded them this session (no new load), else null. */
export async function loadedScripture() {
  if (!scripturePending) return null;
  const index = await scripturePending;
  return index && scriptureLoaded ? { index, passages: scriptureLoaded } : null;
}

/**
 * Embed the question (and its parts, and any lexical candidate replies) and return a context
 * for askField(). Returns null if the model cannot load, so Ask keeps the lexical path.
 * loadScripturePassages: optional async function returning the scripture passages.
 */
export async function prepareMeaning(question, { replies = [], spiritual = false, loadScripturePassages = null } = {}) {
  if (failed) return null;
  const embedder = await loadEmbedder();
  if (!embedder) return null;
  const queries = [question, ...splitQuestion(question)].filter((text) => text && !hasVector(`q:${text}`));
  if (queries.length) {
    const vectors = await embedder.embed(queries, { maxLength: MODEL_INFO.queryMaxTokens, batchSize: 4 });
    queries.forEach((text, i) => putVector(`q:${text}`, vectors[i]));
  }
  const passages = replies.filter((text) => text && !hasVector(`p:${text}`));
  if (passages.length) {
    const vectors = await embedder.embed(passages, { maxLength: MODEL_INFO.passageMaxTokens, batchSize: 2 });
    passages.forEach((text, i) => putVector(`p:${text}`, vectors[i]));
  }
  let scripture = null;
  const plain = context(null);
  if ((spiritual || meaningRoutesScripture(plain, question)) && typeof loadScripturePassages === "function") {
    const loaded = await loadScripturePassages();
    scripture = await loadScriptureRows(loaded?.passages || loaded);
  }
  return context(scripture);
}

/**
 * Vectors for approved web notes, made after the person approves them and never on the hot path.
 * Returns { model, vectors } or null when the model cannot load. The static field-note index is not touched.
 */
export async function embedNotes(texts) {
  if (failed || !texts?.length) return null;
  const embedder = await loadEmbedder();
  if (!embedder) return null;
  const vectors = await embedder.embed(texts, { maxLength: MODEL_INFO.passageMaxTokens, batchSize: 4 });
  return { model: MODEL_INFO.file, vectors };
}

// R16.1: background meaning indexing gets its own session limited to ONE CPU thread. R16 indexed
// with the Ask session, which onnxruntime runs on every core, so a long index starved the UI and JS
// threads and the whole app lagged. Same model file, so stored vectors are the same. The session is
// made only when indexing runs and released after a short idle, so it costs no memory otherwise.
const INDEX_SESSION_IDLE_MS = 30 * 1000;
let indexPending = null;
let indexSession = null;
let indexRelease = null;
let indexInFlight = 0;

function loadIndexEmbedder() {
  if (!indexPending) {
    indexPending = (async () => {
      const ort = require("onnxruntime-react-native");
      const asset = Asset.fromModule(MODEL_ASSET);
      await asset.downloadAsync();
      indexSession = await ort.InferenceSession.create(asset.localUri || asset.uri, {
        intraOpNumThreads: 1,
        interOpNumThreads: 1,
        executionMode: "sequential"
      });
      return createEmbedder({ ort, session: indexSession });
    })().catch(() => {
      indexPending = null;
      indexSession = null;
      return null;
    });
  }
  return indexPending;
}

function releaseIndexSessionSoon() {
  if (indexRelease) clearTimeout(indexRelease);
  if (indexInFlight > 0) return;
  indexRelease = setTimeout(() => {
    indexRelease = null;
    const session = indexSession;
    indexSession = null;
    indexPending = null;
    session?.release?.().catch?.(() => {});
  }, INDEX_SESSION_IDLE_MS);
}

/** Vectors for background meaning indexing (documents, imported books): one thread, small runs. */
export async function embedForIndex(texts) {
  if (failed || !texts?.length) return null;
  if (indexRelease) {
    clearTimeout(indexRelease);
    indexRelease = null;
  }
  indexInFlight += 1;
  try {
    const embedder = await loadIndexEmbedder();
    if (!embedder) return await embedNotes(texts);
    const vectors = await embedder.embed(texts, { maxLength: MODEL_INFO.passageMaxTokens, batchSize: 8 });
    return { model: MODEL_INFO.file, vectors };
  } finally {
    indexInFlight -= 1;
    releaseIndexSessionSoon();
  }
}
