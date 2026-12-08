import { computed, Injectable, signal } from '@angular/core';
import { LATEST_DOCUMENTED_RELEASE_VERSION } from './release-notes.generated';

const SEEN_RELEASE_STORAGE_KEY = 'iglesia238.seen_release_version';

function readStoredSeenVersion(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(SEEN_RELEASE_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

function writeStoredSeenVersion(version: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SEEN_RELEASE_STORAGE_KEY, version);
    }
  } catch {
    // Storage unavailable (private mode or sandboxed browser context).
  }
}

/**
 * Tracks whether the signed-in user has already visited the latest documented product release
 * in `RELEASE_NOTES.md`, avoiding false alerts on internal infrastructure patches.
 */
@Injectable({ providedIn: 'root' })
export class ReleaseNotesStateService {
  readonly latestVersion = LATEST_DOCUMENTED_RELEASE_VERSION;
  private readonly seenVersion = signal<string | null>(readStoredSeenVersion());

  readonly hasUnread = computed(() => this.seenVersion() !== this.latestVersion);

  markLatestAsSeen(): void {
    if (this.seenVersion() === this.latestVersion) {
      return;
    }
    this.seenVersion.set(this.latestVersion);
    writeStoredSeenVersion(this.latestVersion);
  }
}
