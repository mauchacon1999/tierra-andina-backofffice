import type {
  PayableListQueryInput,
  ProductListQueryInput,
  TripListQueryInput,
} from "@ta/validators";

/** SWR keys. Always use this factory: never write keys inline (CLAUDE.md §10). */
export const queryKeys = {
  me: ["me"] as const,
  home: ["home"] as const,
  settings: ["settings"] as const,
  products: {
    all: ["products"] as const,
    list: (params: ProductListQueryInput) => ["products", "list", params] as const,
    detail: (id: string) => ["products", "detail", id] as const,
  },
  productCategories: ["product-categories"] as const,
  exchangeRates: {
    all: ["exchange-rates"] as const,
    official: ["exchange-rates", "official"] as const,
    day: (date: string) => ["exchange-rates", "day", date] as const,
    range: (from: string, to: string) => ["exchange-rates", "range", from, to] as const,
  },
  suppliers: ["suppliers"] as const,
  supplier: (id: string) => ["suppliers", "detail", id] as const,
  expenseCategories: ["expense-categories"] as const,
  payables: {
    all: ["payables"] as const,
    list: (params: PayableListQueryInput) => ["payables", "list", params] as const,
    detail: (id: string) => ["payables", "detail", id] as const,
    mobilePayment: (id: string) => ["payables", "mobile-payment", id] as const,
  },
  receipts: ["receipts"] as const,
  users: ["users"] as const,
  paymentMethods: ["payment-methods"] as const,
  customers: (search: string) => ["customers", search] as const,
  dailyCloses: {
    all: ["daily-closes"] as const,
    day: (date: string) => ["daily-closes", "day", date] as const,
    range: (from: string, to: string) => ["daily-closes", "range", from, to] as const,
    pending: ["daily-closes", "pending"] as const,
  },
  mobilePayments: {
    all: ["mobile-payments"] as const,
    pending: ["mobile-payments", "pending"] as const,
    ofClose: (closeId: string) => ["mobile-payments", "close", closeId] as const,
  },
  shoppingList: ["shopping-list"] as const,
  tasks: ["tasks"] as const,
  taskAssignees: ["tasks", "assignees"] as const,
  priceLists: {
    current: ["price-lists", "current"] as const,
    proposal: ["price-lists", "proposal"] as const,
    manual: ["price-lists", "manual"] as const,
  },
  trips: {
    all: ["trips"] as const,
    list: (params: TripListQueryInput) => ["trips", "list", params] as const,
    detail: (id: string) => ["trips", "detail", id] as const,
  },
};

function startsWith(prefix: readonly string[]) {
  return (key: unknown): boolean => Array.isArray(key) && key[0] === prefix[0];
}

/** Match every key of a group, to revalidate lists and details at once. */
export const isProductsKey = startsWith(queryKeys.products.all);
export const isExchangeRatesKey = startsWith(queryKeys.exchangeRates.all);
export const isTripsKey = startsWith(queryKeys.trips.all);
export const isDailyClosesKey = startsWith(queryKeys.dailyCloses.all);
export const isSuppliersKey = startsWith(queryKeys.suppliers);
export const isPayablesKey = startsWith(queryKeys.payables.all);
export const isMobilePaymentsKey = startsWith(queryKeys.mobilePayments.all);
