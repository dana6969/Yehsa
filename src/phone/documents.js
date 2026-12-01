// Downloaded documents, phone side: the shared service over sealed files, the on-device meaning
// model, and a small React hook. See symbolic/docs/doc_service.js for what is stored and how.
import { useEffect, useState } from "react";
import nacl from "tweetnacl";
import { createDocService } from "../../symbolic/docs/doc_service.js";
import { documentIntent } from "../../symbolic/docs/doc_find.js";
import { getVector } from "../../symbolic/meaning/vector_cache.js";
import { docFiles } from "./doc_files";
import { embedForIndex } from "./meaning_provider";
import { indexGate } from "./index_gate.js";
import { createAdapter } from "./secure_adapter";

export {
  documentIndexStatus, formatDocumentIndexStatus, importedBooksIndexStatus,
  formatImportedBooksIndexStatus, MAX_VECTOR_SECTIONS
} from "../../symbolic/docs/index_status.js";

const secrets = createAdapter("yehsa.docs");

export const documents = createDocService({
  getSecret: (name) => secrets.getSecret(name),
  setSecret: (name, value) => secrets.setSecret(name, value),
  deleteSecret: (name) => secrets.deleteSecret(name),
  readFile: docFiles.readFile,
  writeFile: docFiles.writeFile,
  deleteFile: docFiles.deleteFile,
  fileSize: docFiles.fileSize,
  get fetchImpl() {
    return globalThis.fetch ? globalThis.fetch.bind(globalThis) : null;
  },
  // Meaning indexing: a one-thread model session, and the gate decides when a batch may run
  // (not at launch, not while you use the phone, paced; see index_gate.js).
  embed: (texts) => embedForIndex(texts),
  indexGate,
  randomBytes: (n) => nacl.randomBytes(n)
});

export { documentIntent };

/** The question vector the meaning matcher already made for this question, if it ran. */
export function questionVector(question) {
  return getVector(`q:${question}`) || null;
}

export function useDocuments() {
  const [snap, setSnap] = useState(documents.snapshot());
  useEffect(() => {
    const off = documents.subscribe(setSnap);
    documents.load().then(() => setSnap(documents.snapshot()));
    return off;
  }, []);
  return snap;
}
