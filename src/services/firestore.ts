import { Firestore } from "@google-cloud/firestore";

let db: Firestore | null = null;

/**
 * Get the Firestore singleton.
 * On Cloud Run, uses default credentials (no config needed).
 * Locally, uses GOOGLE_CLOUD_PROJECT env or Firestore emulator.
 */
export function getFirestore(): Firestore {
  if (!db) {
    db = new Firestore({
      projectId: process.env.GOOGLE_CLOUD_PROJECT || undefined,
    });
  }
  return db;
}
