import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { environment } from '../../../environments/environment';
import { bogotaTodayIso } from '../../core/time/bogota-date';
import { CustomTooltipDirective } from '../../shared/ui/custom-tooltip.directive';
import { EmptyStateComponent } from '../../shared/ui/feedback.components';
import { IconComponent } from '../../shared/ui/icon.component';
import { countTotals, filterReleases, formatRelativeDateEs, formatReleaseDateEs } from './data/changes-history.helper';
import {
  LATEST_DOCUMENTED_RELEASE_DATE,
  LATEST_DOCUMENTED_RELEASE_VERSION,
  RELEASE_NOTES,
  ReleaseChangeCategory,
  ReleaseNoteEntry,
} from './data/release-notes.generated';
import { ReleaseNotesStateService } from './data/release-notes-state.service';

const INITIAL_VISIBLE_COUNT = 8;

@Component({
  selector: 'app-changes-history-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CustomTooltipDirective, EmptyStateComponent, FormsModule, IconComponent],
  templateUrl: './changes-history.page.html',
  styleUrl: './changes-history.page.scss',
})
export class ChangesHistoryPage implements OnInit {
  private readonly releaseNotesState = inject(ReleaseNotesStateService);
  private readonly todayIso = bogotaTodayIso();

  protected readonly currentVersion = environment.appVersion;
  protected readonly latestVersion = LATEST_DOCUMENTED_RELEASE_VERSION;
  protected readonly latestDateLabel = formatReleaseDateEs(LATEST_DOCUMENTED_RELEASE_DATE);
  protected readonly totals = countTotals(RELEASE_NOTES);

  protected readonly searchQuery = signal('');
  protected readonly selectedCategory = signal<'all' | ReleaseChangeCategory>('all');
  protected readonly showAllVersions = signal(false);
  protected readonly expandedVersions = signal<ReadonlySet<string>>(
    new Set([LATEST_DOCUMENTED_RELEASE_VERSION]),
  );

  protected readonly filteredReleases = computed<readonly ReleaseNoteEntry[]>(() =>
    filterReleases(RELEASE_NOTES, this.selectedCategory(), this.searchQuery()),
  );

  protected readonly visibleReleases = computed<readonly ReleaseNoteEntry[]>(() => {
    const all = this.filteredReleases();
    if (this.showAllVersions() || this.searchQuery().trim().length > 0) {
      return all;
    }
    return all.slice(0, INITIAL_VISIBLE_COUNT);
  });

  protected readonly hiddenCount = computed(() =>
    Math.max(0, this.filteredReleases().length - this.visibleReleases().length),
  );

  protected readonly allExpanded = computed(() => {
    const visible = this.visibleReleases();
    const expanded = this.expandedVersions();
    return visible.length > 0 && visible.every((r) => expanded.has(r.version));
  });

  ngOnInit(): void {
    this.releaseNotesState.markLatestAsSeen();
  }

  protected formatDate(isoDate: string): string {
    return formatReleaseDateEs(isoDate);
  }

  protected formatRelative(isoDate: string): string {
    return formatRelativeDateEs(isoDate, this.todayIso);
  }

  protected isExpanded(version: string): boolean {
    return this.expandedVersions().has(version);
  }

  protected toggleVersion(version: string): void {
    const next = new Set(this.expandedVersions());
    if (next.has(version)) {
      next.delete(version);
    } else {
      next.add(version);
    }
    this.expandedVersions.set(next);
  }

  protected toggleExpandAll(): void {
    if (this.allExpanded()) {
      this.expandedVersions.set(new Set());
      return;
    }
    this.expandedVersions.set(new Set(this.visibleReleases().map((r) => r.version)));
  }

  protected onCategoryChange(category: 'all' | ReleaseChangeCategory): void {
    this.selectedCategory.set(category);
    if (category === 'all' && this.searchQuery().trim().length === 0) {
      this.expandedVersions.set(new Set([LATEST_DOCUMENTED_RELEASE_VERSION]));
      return;
    }
    this.expandedVersions.set(new Set(this.filteredReleases().map((r) => r.version)));
  }

  protected onSearchChange(query: string): void {
    this.searchQuery.set(query);
    if (query.trim().length === 0 && this.selectedCategory() === 'all') {
      this.expandedVersions.set(new Set([LATEST_DOCUMENTED_RELEASE_VERSION]));
      return;
    }
    this.expandedVersions.set(new Set(this.filteredReleases().map((r) => r.version)));
  }

  protected resetFilters(): void {
    this.searchQuery.set('');
    this.selectedCategory.set('all');
    this.expandedVersions.set(new Set([LATEST_DOCUMENTED_RELEASE_VERSION]));
  }
}
