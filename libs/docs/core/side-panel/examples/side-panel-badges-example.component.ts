import { ChangeDetectionStrategy, Component, model, signal } from '@angular/core';
import { SidePanelModule } from '@fundamental-ngx/core/side-panel';

@Component({
    selector: 'fd-side-panel-badges-example',
    templateUrl: './side-panel-badges-example.component.html',
    styleUrl: './side-panel.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [SidePanelModule]
})
export class SidePanelBadgesExampleComponent {
    activeItem = model<string | null>(null);

    filterDot = signal(true);
    sortBadge = signal<number | null>(5);
    groupBadge = signal<number | null>(33);
    tasksBadge = signal<number | null>(120);
    chartDot = signal(true);
    chartBadge = signal<number | null>(3);

    resetAll(): void {
        // Signal inputs update during CD, not synchronously. Clear the indicators, then restore
        // them on the next tick so the linkedSignal inside each item sees the source change and
        // shows the attention dot again.
        const badges = [this.sortBadge, this.groupBadge, this.tasksBadge, this.chartBadge];
        const values = badges.map((badge) => badge());
        this.filterDot.set(false);
        this.chartDot.set(false);
        badges.forEach((badge) => badge.set(null));
        setTimeout(() => {
            this.filterDot.set(true);
            this.chartDot.set(true);
            badges.forEach((badge, i) => badge.set(values[i]));
        });
    }
}
