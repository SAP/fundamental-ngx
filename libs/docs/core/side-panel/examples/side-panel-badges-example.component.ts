import { ChangeDetectionStrategy, Component, model, signal } from '@angular/core';
import { ButtonComponent } from '@fundamental-ngx/core/button';
import { SidePanelModule } from '@fundamental-ngx/core/side-panel';

@Component({
    selector: 'fd-side-panel-badges-example',
    templateUrl: './side-panel-badges-example.component.html',
    styleUrl: './side-panel.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [SidePanelModule, ButtonComponent]
})
export class SidePanelBadgesExampleComponent {
    activeItem = model<string | null>(null);

    filterDot = signal(true);
    sortBadge = signal<number | null>(5);
    groupBadge = signal<number | null>(33);
    tasksBadge = signal<number | null>(120);
    chartBadge = signal<number | null>(3);

    /** A new count arrives: the count animates and the dot is shown again. */
    addSortItem(): void {
        this.sortBadge.update((count) => (count ?? 0) + 1);
    }

    /** Every counted item gets a new count, so every dot is shown again. */
    addNotifications(): void {
        this.sortBadge.update((count) => (count ?? 0) + 1);
        this.groupBadge.update((count) => (count ?? 0) + 1);
        this.tasksBadge.update((count) => (count ?? 0) + 1);
        this.chartBadge.update((count) => (count ?? 0) + 1);
    }

    /** Hides or shows the dot of the Filter item, which has no count. */
    toggleFilterDot(): void {
        this.filterDot.update((shown) => !shown);
    }
}
