import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CheckboxComponent } from '@fundamental-ngx/core/checkbox';
import { ContentDensityDirective } from '@fundamental-ngx/core/content-density';
import { RadioButtonComponent } from '@fundamental-ngx/core/radio';
import { SidePanelModule } from '@fundamental-ngx/core/side-panel';

interface MobileExampleItem {
    id: string;
    icon: string;
    label: string;
    /** Attention dot (`true`/`false`) shown on the tab. */
    attentionDot?: boolean;
    /** Numeric count shown on the tab. */
    badge?: number;
}

@Component({
    selector: 'fd-side-panel-mobile-example',
    templateUrl: './side-panel-mobile-example.component.html',
    styleUrl: './side-panel.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [SidePanelModule, ContentDensityDirective, RadioButtonComponent, CheckboxComponent, FormsModule]
})
export class SidePanelMobileExampleComponent {
    density = signal<'cozy' | 'compact'>('cozy');
    singleAction = signal(false);
    activeItem = signal<string | null>(null);
    open = signal(false);

    readonly items: MobileExampleItem[] = [
        { id: 'group', icon: 'group', label: 'Group Name', attentionDot: true },
        { id: 'label-two', icon: 'bell', label: 'Label Two', badge: 5 },
        { id: 'label', icon: 'action-settings', label: 'Label' },
        { id: 'long-group', icon: 'customer', label: 'Long Group Name Here', badge: 120 },
        // More than four items: the tab bar scrolls horizontally (no overflow menu on mobile).
        { id: 'calendar', icon: 'calendar', label: 'Calendar', badge: 12, attentionDot: false },
        { id: 'documents', icon: 'documents', label: 'Documents' },
        { id: 'map', icon: 'map', label: 'Map' },
        { id: 'messages', icon: 'email', label: 'Messages', attentionDot: true, badge: 3 }
    ];

    /** The "Single action" variant renders only the first item. */
    readonly shownItems = computed(() => (this.singleAction() ? this.items.slice(0, 1) : this.items));

    /** Placeholder paragraphs so the main area scrolls (scrolling down hides the tab labels). */
    readonly paragraphs = Array.from({ length: 12 }, (_, i) => i + 1);

    /** Placeholder paragraphs so the open panel's body scrolls (and can take keyboard focus). */
    readonly panelParagraphs = Array.from({ length: 8 }, (_, i) => i + 1);
}
