import { JsonPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
    ShellbarActionComponent,
    ShellbarActionsComponent,
    ShellbarBrandingComponent,
    ShellbarComponent,
    ShellbarContextAreaComponent,
    ShellbarSizes,
    ShellbarTitleComponent
} from '@fundamental-ngx/core/shellbar';
import { PlatformSearchFieldModule, SuggestionItem } from '@fundamental-ngx/platform/search-field';

interface OverflowAction {
    glyph: string;
    label: string;
}

@Component({
    selector: 'e2e-shellbar-search-open',
    templateUrl: './shellbar-search-open.component.html',
    imports: [
        JsonPipe,
        ShellbarComponent,
        ShellbarBrandingComponent,
        ShellbarTitleComponent,
        ShellbarContextAreaComponent,
        ShellbarActionsComponent,
        ShellbarActionComponent,
        PlatformSearchFieldModule
    ]
})
export class ShellbarSearchOpenComponent {
    readonly mode = signal<string>(inject(ActivatedRoute).snapshot.queryParamMap.get('mode') ?? 'direct');
    readonly hasSearch = signal<boolean>(inject(ActivatedRoute).snapshot.queryParamMap.get('search') !== '0');
    readonly pinnedSize = signal<ShellbarSizes | undefined>(
        (inject(ActivatedRoute).snapshot.queryParamMap.get('size') as ShellbarSizes | null) ?? undefined
    );

    readonly cancelSearchCount = signal(0);
    readonly searchOpenCount = signal(0);
    readonly searchOpenValues = signal<boolean[]>([]);

    readonly suggestions: SuggestionItem[] = [
        { value: 'Apple' },
        { value: 'Apricot' },
        { value: 'Banana' },
        { value: 'Cherry' }
    ];

    /** 12 labelled actions for overflow mode — each must be a single root node in the template */
    readonly overflowActions: OverflowAction[] = [
        { glyph: 'action-settings', label: 'Settings' },
        { glyph: 'bell', label: 'Notifications' },
        { glyph: 'appointment-2', label: 'Calendar' },
        { glyph: 'email', label: 'Email' },
        { glyph: 'employee', label: 'Profile' },
        { glyph: 'sys-help', label: 'Help' },
        { glyph: 'download', label: 'Download' },
        { glyph: 'upload', label: 'Upload' },
        { glyph: 'print', label: 'Print' },
        { glyph: 'share', label: 'Share' },
        { glyph: 'filter', label: 'Filter' },
        { glyph: 'sort', label: 'Sort' }
    ];

    /** Active overflow actions: non-empty only in overflow mode so @for can project without @if wrapper */
    protected readonly activeOverflowActions = computed(() => (this.mode() === 'overflow' ? this.overflowActions : []));

    onCancelSearch(): void {
        this.cancelSearchCount.update((n) => n + 1);
    }

    onSearchOpen(open: boolean): void {
        this.searchOpenCount.update((n) => n + 1);
        this.searchOpenValues.update((values) => [...values, open]);
    }
}
