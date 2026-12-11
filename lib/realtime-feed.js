"use client";
// Realtime: every change on the server rewrites one small document,
// dataVersions/feed ({v: {key: token}}). The browser listens to it (one read when it
// starts, one per change) and, when a token it depends on changes, fetches only that
// data again through the API. Security rules let signed-in users read this document
// only; it holds random tokens, no school data.
import { firestoreClient } from "./firebase-client.js";

// Two documents: "feed" (everything but attendance) and "attendance" (att~{date}
// tokens, which change with every attendance mark). Screens subscribe only to the
// ones they need, so an attendance mark does not cost a read on every open screen.
const channels = new Map();

function channel(name) {
  if (!channels.has(name)) channels.set(name, { listeners: new Set(), unsubscribe: null, starting: null, latest: null, stopped: false });
  return channels.get(name);
}

async function start(name, ch) {
  const db = await firestoreClient();
  const { doc, onSnapshot } = await import("firebase/firestore");
  if (!ch.listeners.size) return;
  ch.unsubscribe = onSnapshot(doc(db, "dataVersions", name), snap => {
    ch.latest = snap.exists() ? (snap.data()?.v || {}) : {};
    for (const listener of ch.listeners) { try { listener(ch.latest); } catch {} }
  }, error => {
    // Without permission the app still works: it revalidates on focus.
    console.warn("Realtime feed unavailable:", error?.code || error?.message);
  });
}

/** Call onChange(tokens) on every change of one feed document. Returns a stop function. */
export function subscribeFeed(onChange, name = "feed") {
  const ch = channel(name);
  ch.listeners.add(onChange);
  if (ch.latest) onChange(ch.latest);
  if (!ch.unsubscribe && !ch.starting) ch.starting = start(name, ch).catch(e => console.warn("Realtime feed:", e?.message)).finally(() => { ch.starting = null; });
  return () => {
    ch.listeners.delete(onChange);
    if (!ch.listeners.size && ch.unsubscribe) { ch.unsubscribe(); ch.unsubscribe = null; ch.latest = null; }
  };
}

/** Keys whose token in the feed differs from the ones a cached entry was built from. */
export function changedKeys(entryVersions, feed) {
  if (!entryVersions || !feed) return [];
  return Object.keys(entryVersions).filter(k => k !== "actor" && k !== "build" && String(feed[k] || "0") !== entryVersions[k]);
}
