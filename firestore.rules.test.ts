/**
 * Phase 0 Security Specification Test Suite for Chittabilas Firestore Rules.
 * Verifies the "Dirty Dozen" adversarial payloads against the Eight Pillars invariants.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid?: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const dirtyDozenCases: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read of products',
    operation: 'list',
    path: '/shops/chittabilas_main/products',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email reading customer dues PII',
    operation: 'list',
    path: '/shops/chittabilas_main/dues',
    auth: { uid: 'u1', email: 'chittabilash@gmail.com', email_verified: false },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Non-member authenticated user reading customer phone PII',
    operation: 'get',
    path: '/shops/chittabilas_main/dues/due_1',
    auth: { uid: 'outsider_uid', email: 'outsider@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection on product create',
    operation: 'create',
    path: '/shops/chittabilas_main/products/prod_1',
    auth: { uid: 'owner_uid', email: 'chittabilash@gmail.com', email_verified: true },
    payload: {
      shopId: 'chittabilas_main',
      category: 'Lipsticks',
      brand: 'Lakme',
      productName: 'Matte Lip',
      buyingPrice: 200,
      sellingPrice: 350,
      stock: 10,
      reorderThreshold: 3,
      expiryDate: '',
      lastSoldBy: '',
      createdBy: 'champak',
      isAdmin: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'ID poisoning with invalid characters and oversized ID',
    operation: 'create',
    path: '/shops/chittabilas_main/products/' + 'a'.repeat(150),
    auth: { uid: 'owner_uid', email: 'chittabilash@gmail.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Negative stock or negative buyingPrice in product payload',
    operation: 'create',
    path: '/shops/chittabilas_main/products/prod_neg',
    auth: { uid: 'owner_uid', email: 'chittabilash@gmail.com', email_verified: true },
    payload: {
      shopId: 'chittabilas_main',
      category: 'Lipsticks',
      brand: 'Lakme',
      productName: 'Matte Lip',
      buyingPrice: -50,
      sellingPrice: 350,
      stock: -2,
      reorderThreshold: 3,
      expiryDate: '',
      lastSoldBy: '',
      createdBy: 'champak',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client-forged past createdAt timestamp on sale creation',
    operation: 'create',
    path: '/shops/chittabilas_main/sales/sale_1',
    auth: { uid: 'owner_uid', email: 'chittabilash@gmail.com', email_verified: true },
    payload: {
      shopId: 'chittabilas_main',
      productId: 'prod_1',
      productName: 'Matte Lip',
      category: 'Lipsticks',
      brand: 'Lakme',
      quantity: 1,
      buyingPrice: 200,
      sellingPrice: 350,
      totalAmount: 350,
      paidAmount: 350,
      dueAmount: 0,
      paymentMode: 'cash',
      customerName: 'Walk-in',
      customerPhone: '',
      soldBy: 'champak',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Non-admin shop member attempting to create staffUser',
    operation: 'create',
    path: '/shops/chittabilas_main/staffUsers/rogue',
    auth: { uid: 'staff_uid', email: 'staff@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Mutating immutable createdBy or shopId on existing product',
    operation: 'update',
    path: '/shops/chittabilas_main/products/prod_1',
    auth: { uid: 'staff_uid', email: 'staff@example.com', email_verified: true },
    payload: { shopId: 'other_shop', createdBy: 'attacker' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Blanket list query on approvedEmails by non-admin',
    operation: 'list',
    path: '/shops/chittabilas_main/approvedEmails',
    auth: { uid: 'outsider_uid', email: 'outsider@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized string > 160 chars in productName',
    operation: 'create',
    path: '/shops/chittabilas_main/products/prod_big',
    auth: { uid: 'owner_uid', email: 'chittabilash@gmail.com', email_verified: true },
    payload: { productName: 'X'.repeat(200) },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Member document spoofing another user UID',
    operation: 'create',
    path: '/shops/chittabilas_main/members/victim_uid',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    payload: { uid: 'victim_uid', role: 'owner' },
    expectedResult: 'PERMISSION_DENIED',
  },
];
