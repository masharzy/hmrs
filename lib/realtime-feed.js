"use client";
// Realtime: every change on the server rewrites one small document,
// dataVersions/feed ({v: {key: token}}). The browser listens to it (one read when it
// starts, one per change) and, when a token it depends on changes, fetches only that
// data again through the API. Security rules let signed-in users read this document
// only; it holds random tokens, no school data.
import { firestoreClient } from "./firebase-client.js";

const listeners = new Set();
let unsubscribe = null, starting = null, latest = null;

async function start() {
  const db = await firestoreClient();
  const { doc, onSnapshot } = await import("firebase/firestore");
  unsubscribe = onSnapshot(doc(db, "dataVersions", "feed"), snap => {
    latest = snap.exists() ? (snap.data()?.v || {}) : {};
    for (const listener of listeners) { try { listener(latest); } catch {} }
  }, error => {
    // Without permission (rules not deployed) the app still works: it revalidates on focus.
    console.warn("Realtime feed unavailable:", error?.code || error?.message);
  });
}

/** Call onChange(tokens) on every change. Returns a function that stops listening. */
export function subscribeFeed(onChange) {
  listeners.add(onChange);
  if (latest) onChange(latest);
  if (!unsubscribe && !starting) starting = start().catch(e => console.warn("Realtime feed:", e?.message)).finally(() => { starting = null; });
  return () => {
    listeners.delete(onChange);
    if (!listeners.size && unsubscribe) { unsubscribe(); unsubscribe = null; latest = null; }
  };
}

/** Keys whose token in the feed differs from the ones a cached entry was built from. */
export function changedKeys(entryVersions, feed) {
  if (!entryVersions || !feed) return [];
  return Object.keys(entryVersions).filter(k => k !== "actor" && k !== "build" && String(feed[k] || "0") !== entryVersions[k]);
}
