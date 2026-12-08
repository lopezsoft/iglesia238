import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { VersionUpdateService } from './core/version/version-update.service';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
export class App {
  private readonly versionUpdate = inject(VersionUpdateService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      this.versionUpdate.startMonitoring();
      this.syncLegacyHashRoute();
      const win = this.document.defaultView;
      if (win) {
        const handler = () => this.syncLegacyHashRoute();
        win.addEventListener('hashchange', handler);
        this.destroyRef.onDestroy(() => win.removeEventListener('hashchange', handler));
      }
    });
  }

  /** Redirects legacy hash deep-links such as `/#/changes-history` to the SPA path `/changes-history`. */
  private syncLegacyHashRoute(): void {
    const hash = this.document.defaultView?.location.hash ?? '';
    if (/^#\/?changes-history\/?$/i.test(hash)) {
      void this.router.navigateByUrl('/changes-history', { replaceUrl: true });
    }
  }
}
