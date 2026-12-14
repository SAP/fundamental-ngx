import { Component, DebugElement, ElementRef, getDebugNode, inject, OnDestroy, signal } from '@angular/core';
import {
    GuardsCheckStart,
    NavigationCancel,
    NavigationEnd,
    NavigationError,
    NavigationStart,
    Router,
    RouterLink
} from '@angular/router';
import { ClickedDirective } from '@fundamental-ngx/cdk/utils';
import { MenuComponent } from '@fundamental-ngx/core/menu';
import {
    ShellbarBrandingComponent as CoreShellbarBrandingComponent,
    ShellbarActionComponent,
    ShellbarActionsComponent,
    ShellbarComponent,
    ShellbarContextAreaComponent,
    ShellbarLogoComponent,
    ShellbarNeverHideDirective,
    ShellbarTitleComponent
} from '@fundamental-ngx/core/shellbar';
import { filter, finalize, map, race, Subscription, take, timer } from 'rxjs';

type RouterRecorderMode = 'cancel' | 'error' | 'success' | 'timeout';
type F5Mode = 'callback' | 'router' | 'teardown';
type F5Method = 'pointer' | 'Enter' | 'Space' | 'none';

type F5Trace = {
    schema: 'sb014018-f5-v1';
    observer: 'MenuComponent.isOpen.subscribe';
    mode: F5Mode;
    method: F5Method;
    initialOpen: boolean;
    cleaned: boolean;
    events: Array<Record<string, unknown> & { seq: number; kind: string }>;
};

type F5Observer = {
    trace: F5Trace;
    menuHost: HTMLElement;
    cleanups: Array<() => void>;
};

@Component({
    selector: 'e2e-shellbar-branding',
    templateUrl: './shellbar-branding.component.html',
    imports: [
        ClickedDirective,
        RouterLink,
        ShellbarActionComponent,
        ShellbarActionsComponent,
        CoreShellbarBrandingComponent,
        ShellbarComponent,
        ShellbarContextAreaComponent,
        ShellbarLogoComponent,
        ShellbarNeverHideDirective,
        ShellbarTitleComponent
    ]
})
export class ShellbarBrandingComponent implements OnDestroy {
    readonly width = signal(1200);
    readonly routerWidth = signal(1200);
    readonly callbackOperations = signal(0);
    readonly callbackEvents = signal<string[]>([]);
    readonly isolatedOperations = signal(0);
    readonly isolatedEvents = signal<string[]>([]);
    readonly routerPresent = signal(true);
    readonly routerReplacement = signal(false);
    readonly routerDestination = signal('/__e2e/shellbar/branding-home');
    readonly routerSourceOperations = signal(0);

    private readonly _elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly _router = inject(Router);
    private _f5Observer: F5Observer | null = null;
    private _routerRecorder: Subscription | null = null;
    private _routerRecorderSequence = 0;

    constructor() {
        document.body.dataset.shellbarBrandingBoot ??= String(performance.timeOrigin);
        document.body.dataset.shellbarBrandingCallbackOperations ??= '0';
        document.body.dataset.shellbarBrandingNavigationEnds ??= '0';
        document.body.dataset.shellbarBrandingRouterSourceOperations ??= '0';
        document.body.dataset.shellbarBrandingRouterRecorderArms ??= '0';
        document.body.dataset.shellbarBrandingRouterRecorderReleases ??= '0';
        document.body.dataset.shellbarBrandingRouterRecorderActive ??= '0';
    }

    setWide(): void {
        this.width.set(1200);
        this.routerWidth.set(1200);
    }

    setNarrow(): void {
        this.width.set(320);
    }

    setRouterNarrow(): void {
        this.routerWidth.set(120);
    }

    setRouterMode(mode: RouterRecorderMode): void {
        const destinations: Record<RouterRecorderMode, string> = {
            cancel: '/__e2e/shellbar/branding-cancel',
            error: '/__e2e/shellbar/branding-error',
            success: '/__e2e/shellbar/branding-home',
            timeout: '/__e2e/shellbar/branding'
        };
        this.routerDestination.set(destinations[mode]);
    }

    routerActivated(source: 'original' | 'replacement'): void {
        this._recordF5SourceOperation('router', source);
        this.routerSourceOperations.update((count) => count + 1);
        document.body.dataset.shellbarBrandingRouterSourceOperations = String(
            Number(document.body.dataset.shellbarBrandingRouterSourceOperations ?? '0') + 1
        );
        document.body.dataset.shellbarBrandingRouterLastSource = source;
        this._armRouterRecorder();
    }

    callbackActivated(event: MouseEvent | KeyboardEvent): void {
        this._recordF5SourceOperation('callback', this._eventReceipt(event));
        this.callbackOperations.update((count) => count + 1);
        document.body.dataset.shellbarBrandingCallbackOperations = String(
            Number(document.body.dataset.shellbarBrandingCallbackOperations ?? '0') + 1
        );
        this.callbackEvents.update((events) => [...events, this._eventReceipt(event)]);
    }

    isolatedActivated(event: MouseEvent | KeyboardEvent): void {
        this.isolatedOperations.update((count) => count + 1);
        this.isolatedEvents.update((events) => [...events, this._eventReceipt(event)]);
    }

    armF5Observer(mode: F5Mode, method: F5Method): void {
        if (this._f5Observer) {
            throw new Error('F5 observer is already armed');
        }

        const surfaceName = mode === 'callback' ? 'callback-shellbar' : 'router-shellbar';
        const surface = this._elementRef.nativeElement.querySelector<HTMLElement>(`[data-testid="${surfaceName}"]`);
        const menuHost = surface?.querySelector<HTMLElement>('fd-shellbar-actions-mobile fd-menu');
        const trigger = surface?.querySelector<HTMLElement>(
            'fd-shellbar-actions-mobile button[aria-label="Additional Options"]'
        );
        const actions = Array.from(surface?.querySelectorAll<HTMLElement>('fd-shellbar-action') ?? []);
        const debugNode = menuHost ? getDebugNode(menuHost) : null;
        const menu = debugNode instanceof DebugElement ? debugNode.componentInstance : null;

        if (
            !surface ||
            !menuHost?.isConnected ||
            !trigger?.isConnected ||
            actions.length !== 2 ||
            actions.some((action) => action.checkVisibility()) ||
            !(menu instanceof MenuComponent) ||
            typeof menu.isOpen.subscribe !== 'function'
        ) {
            throw new Error('F5 observer requires the current settled overflow MenuComponent');
        }

        const trace: F5Trace = {
            schema: 'sb014018-f5-v1',
            observer: 'MenuComponent.isOpen.subscribe',
            mode,
            method,
            initialOpen: menu.isOpen(),
            cleaned: false,
            events: []
        };
        this._f5Observer = { trace, menuHost, cleanups: [] };

        const modelSubscription = menu.isOpen.subscribe((value) => this._recordF5('model-output', { value }));
        const routerSubscription = this._router.events
            .pipe(
                filter(
                    (event): event is NavigationStart | GuardsCheckStart =>
                        event instanceof NavigationStart || event instanceof GuardsCheckStart
                )
            )
            .subscribe((event) =>
                this._recordF5('router-event', { event: event.constructor.name, id: event.id, url: event.url })
            );
        const rowName = mode === 'callback' ? 'Callback Product Home' : 'Router Product Home';
        const isObservedRow = (target: EventTarget | null): boolean =>
            target instanceof Element && target.closest('[role="menuitem"]')?.getAttribute('aria-label') === rowName;
        const keyListener = (event: KeyboardEvent): void => {
            if (isObservedRow(event.target)) {
                this._recordF5(event.type === 'keydown' ? 'key-down' : 'key-up', { key: event.key });
            }
        };
        const pointerListener = (event: MouseEvent): void => {
            if (isObservedRow(event.target)) {
                this._recordF5('row-pointer-activation');
            }
        };
        document.addEventListener('keydown', keyListener, true);
        document.addEventListener('keyup', keyListener, true);
        document.addEventListener('click', pointerListener, true);
        this._f5Observer.cleanups.push(
            () => modelSubscription.unsubscribe(),
            () => routerSubscription.unsubscribe(),
            () => document.removeEventListener('keydown', keyListener, true),
            () => document.removeEventListener('keyup', keyListener, true),
            () => document.removeEventListener('click', pointerListener, true)
        );
        this._recordF5('armed');
    }

    markF5BrowserBackAway(): void {
        this._recordF5('browser-back-away');
    }

    recordF5BeforeHistoryBack(): void {
        const observer = this._f5Observer;
        const debugNode = observer ? getDebugNode(observer.menuHost) : null;
        const menu = debugNode instanceof DebugElement ? debugNode.componentInstance : null;

        if (!observer?.menuHost.isConnected || !(menu instanceof MenuComponent)) {
            throw new Error('F5 history checkpoint requires the current connected MenuComponent');
        }

        this._recordF5('before-history-back', { menuOpen: menu.isOpen() });
    }

    finishF5Observer(): void {
        this._cleanF5Observer();
    }

    ngOnDestroy(): void {
        if (this._f5Observer) {
            this._recordF5('fixture-destroy');
            this._cleanF5Observer();
        }
    }

    private _eventReceipt(event: MouseEvent | KeyboardEvent): string {
        return event instanceof KeyboardEvent ? event.type + ':' + event.key : event.type;
    }

    private _recordF5SourceOperation(mode: Exclude<F5Mode, 'teardown'>, source: string): void {
        if (this._f5Observer?.trace.mode === mode) {
            this._recordF5('source-operation', { source });
        }
    }

    private _recordF5(kind: string, data: Record<string, unknown> = {}): void {
        const observer = this._f5Observer;
        if (!observer) {
            return;
        }
        observer.trace.events.push({
            seq: observer.trace.events.length + 1,
            kind,
            ...data,
            time: performance.now(),
            fixtureConnected: this._elementRef.nativeElement.isConnected,
            menuConnected: observer.menuHost.isConnected,
            url: location.pathname
        });
        this._saveF5Trace(observer.trace);
    }

    private _cleanF5Observer(): void {
        const observer = this._f5Observer;
        if (!observer) {
            return;
        }
        this._recordF5('cleanup');
        for (const cleanup of observer.cleanups) {
            cleanup();
        }
        observer.trace.cleaned = true;
        this._saveF5Trace(observer.trace);
        this._f5Observer = null;
    }

    private _saveF5Trace(trace: F5Trace): void {
        document.body.dataset.shellbarBrandingF5Trace = JSON.stringify(trace);
    }

    private _armRouterRecorder(): void {
        if (this._routerRecorder && !this._routerRecorder.closed) {
            this._routerRecorder.unsubscribe();
        }

        const sequence = ++this._routerRecorderSequence;
        document.body.dataset.shellbarBrandingRouterRecorderArms = String(
            Number(document.body.dataset.shellbarBrandingRouterRecorderArms ?? '0') + 1
        );
        document.body.dataset.shellbarBrandingRouterRecorderActive = '1';

        const terminalEvent = this._router.events.pipe(
            filter(
                (event): event is NavigationEnd | NavigationCancel | NavigationError =>
                    event instanceof NavigationEnd ||
                    event instanceof NavigationCancel ||
                    event instanceof NavigationError
            ),
            take(1),
            map((event) => ({
                id: event.id,
                kind:
                    event instanceof NavigationEnd
                        ? ('end' as const)
                        : event instanceof NavigationCancel
                          ? ('cancel' as const)
                          : ('error' as const),
                url: event.url
            }))
        );

        this._routerRecorder = race(
            terminalEvent,
            timer(750).pipe(map(() => ({ id: null, kind: 'timeout' as const, url: this._router.url })))
        )
            .pipe(
                take(1),
                finalize(() => {
                    document.body.dataset.shellbarBrandingRouterRecorderActive = '0';
                    document.body.dataset.shellbarBrandingRouterRecorderReleases = String(
                        Number(document.body.dataset.shellbarBrandingRouterRecorderReleases ?? '0') + 1
                    );
                })
            )
            .subscribe((result) => {
                document.body.dataset.shellbarBrandingRouterRecorderSequence = String(sequence);
                document.body.dataset.shellbarBrandingRouterRecorderLastId = String(result.id ?? '');
                document.body.dataset.shellbarBrandingRouterRecorderLastKind = result.kind;
                document.body.dataset.shellbarBrandingRouterRecorderLastUrl = result.url;
                if (result.kind === 'end') {
                    document.body.dataset.shellbarBrandingNavigationEnds = String(
                        Number(document.body.dataset.shellbarBrandingNavigationEnds ?? '0') + 1
                    );
                }
            });
    }
}

@Component({
    selector: 'e2e-shellbar-branding-home',
    template: '<main data-testid="branding-home"><h1>Branding Home</h1></main>'
})
export class ShellbarBrandingHomeComponent {
    constructor() {
        document.body.dataset.shellbarBrandingHome = String(
            Number(document.body.dataset.shellbarBrandingHome ?? '0') + 1
        );
    }
}
