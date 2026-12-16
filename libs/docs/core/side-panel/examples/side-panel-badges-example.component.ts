import { afterNextRender, ChangeDetectionStrategy, Component, inject, Injector, model, signal } from '@angular/core';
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
    chartDot = signal(true);
    chartBadge = signal<number | null>(3);

    private readonly _injector = inject(Injector);

    /** A new count arrives: the count animates and the dot is shown again. */
    addSortItem(): void {
        this.sortBadge.update((count) => (count ?? 0) + 1);
    }

    resetAll(): void {
        // Inputs only reach the items during change detection. Clear the dots and counts now and restore them
        // after the render that applied the cleared values, so each item sees a real input change and
        // shows its indicator again.
        const badges = [this.sortBadge, this.groupBadge, this.tasksBadge, this.chartBadge];
        const values = badges.map((badge) => badge());
        this.filterDot.set(false);
        this.chartDot.set(false);
        badges.forEach((badge) => badge.set(null));
        afterNextRender(
            () => {
                this.filterDot.set(true);
                this.chartDot.set(true);
                badges.forEach((badge, i) => badge.set(values[i]));
            },
            { injector: this._injector }
        );
    }
}
