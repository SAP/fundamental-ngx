import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';
import { Observable, of } from 'rxjs';

import {
    PlatformTableModule,
    SortDirection,
    TableDataProvider,
    TableDataSource,
    TableState
} from '@fundamental-ngx/platform/table';
import { TableDataSourceDirective } from '@fundamental-ngx/platform/table-helpers';

@Component({
    selector: 'fdp-platform-table-simple-sort-example',
    templateUrl: './platform-table-simple-sort-example.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    encapsulation: ViewEncapsulation.None,
    standalone: true,
    imports: [TableDataSourceDirective, PlatformTableModule]
})
export class PlatformTableSimpleSortExampleComponent {
    source: TableDataSource<Product>;

    constructor() {
        this.source = new TableDataSource(new ProductDataProvider());
    }
}

export interface Product {
    id: number;
    name: string;
    category: string;
    price: number;
    stock: number;
}

/**
 * Product Data Provider with simple sorting
 */
export class ProductDataProvider extends TableDataProvider<Product> {
    items: Product[] = [];
    totalItems = 0;

    fetch(tableState?: TableState): Observable<Product[]> {
        this.items = [...PRODUCTS];

        // apply sorting
        if (tableState?.sortBy && tableState.sortBy.length > 0) {
            this.items = this.sort(tableState);
        }

        this.totalItems = this.items.length;

        return of(this.items);
    }

    private sort({ sortBy }: TableState): Product[] {
        const items = this.items.slice();

        sortBy = sortBy.filter(({ field }) => !!field);

        if (sortBy.length === 0) {
            return items;
        }

        return items.sort((a, b) => {
            for (const { field, direction } of sortBy) {
                const ascModifier = direction === SortDirection.ASC ? 1 : -1;
                const aVal = getNestedValue(field as string, a);
                const bVal = getNestedValue(field as string, b);
                const comparison = aVal > bVal ? 1 : aVal === bVal ? 0 : -1;
                const result = comparison * ascModifier;
                if (result !== 0) {
                    return result;
                }
            }
            return 0;
        });
    }
}

function getNestedValue<T extends Record<string, any>>(key: string, object: T): any {
    return key.split('.').reduce((a, b) => (a ? a[b] : null), object);
}

// Example products
const PRODUCTS: Product[] = [
    { id: 1, name: 'Laptop Pro 15', category: 'Electronics', price: 1299.99, stock: 25 },
    { id: 2, name: 'Wireless Mouse', category: 'Accessories', price: 29.99, stock: 150 },
    { id: 3, name: 'USB-C Cable', category: 'Accessories', price: 12.99, stock: 200 },
    { id: 4, name: 'Monitor 27"', category: 'Electronics', price: 349.99, stock: 45 },
    { id: 5, name: 'Keyboard Mechanical', category: 'Accessories', price: 89.99, stock: 75 },
    { id: 6, name: 'Webcam HD', category: 'Electronics', price: 79.99, stock: 60 },
    { id: 7, name: 'Headphones', category: 'Audio', price: 149.99, stock: 90 },
    { id: 8, name: 'Desk Lamp', category: 'Office', price: 39.99, stock: 120 },
    { id: 9, name: 'Notebook', category: 'Office', price: 4.99, stock: 500 },
    { id: 10, name: 'Pen Set', category: 'Office', price: 9.99, stock: 300 }
];
