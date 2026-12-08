import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  SHOP_ID,
  BOOTSTRAP_OWNER_EMAIL,
  OperationType,
  handleFirestoreError,
} from '../firebase';
import {
  DEFAULT_CATEGORIES_AZ,
  type ApprovedEmailDoc,
  type CategoryDoc,
  type CustomerDueDoc,
  type LedgerEntryDoc,
  type ProductDoc,
  type SaleDoc,
  type StaffUserDoc,
} from '../types';
import { addDaysISO, generateProductBarcode, makeRandomId, sanitizeDocId } from '../utils/shopHelpers';

function shopDocRef() {
  return doc(db, 'shops', SHOP_ID);
}

function subCol(name: string) {
  return collection(db, 'shops', SHOP_ID, name);
}

export async function ensureShopMembershipAndInit(
  uid: string,
  email: string
): Promise<{ authorized: boolean; isOwner: boolean; adminClaimed: boolean }> {
  const cleanEmail = email.trim().toLowerCase();
  const isBootstrapOwner = cleanEmail === BOOTSTRAP_OWNER_EMAIL.toLowerCase();
  const memberRef = doc(db, 'shops', SHOP_ID, 'members', uid);

  try {
    const memberSnap = await getDoc(memberRef);
    const shopSnap = await getDoc(shopDocRef()).catch(() => null);

    if (isBootstrapOwner) {
      if (!shopSnap || !shopSnap.exists()) {
        await setDoc(shopDocRef(), {
          name: 'চিত্তবিলাস',
          tagline: 'চিত্ত ছুঁয়ে যাক প্রতিটি পছন্দ',
          ownerUid: uid,
          ownerEmail: email,
          adminClaimed: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (!memberSnap.exists()) {
        await setDoc(memberRef, {
          shopId: SHOP_ID,
          uid,
          email,
          role: 'owner',
          createdAt: serverTimestamp(),
        });
      }

      // Seed default A-Z English categories once if empty
      const catSnap = await getDocs(query(subCol('categories'), where('shopId', '==', SHOP_ID), limit(5)));
      if (catSnap.empty) {
        const batch = writeBatch(db);
        for (const catName of DEFAULT_CATEGORIES_AZ) {
          const catId = sanitizeDocId(`cat_${catName.toLowerCase()}`);
          batch.set(doc(db, 'shops', SHOP_ID, 'categories', catId), {
            shopId: SHOP_ID,
            name: catName,
            createdBy: 'system',
            createdAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }

      const freshShop = await getDoc(shopDocRef());
      const staffSnap = await getDocs(
        query(subCol('staffUsers'), where('shopId', '==', SHOP_ID), limit(25))
      ).catch(() => null);
      const hasAdminUser = Boolean(
        staffSnap?.docs.some((d) => d.data()?.role === 'admin' && d.data()?.active !== false)
      );
      return {
        authorized: true,
        isOwner: true,
        adminClaimed: Boolean(freshShop.data()?.adminClaimed) && hasAdminUser,
      };
    }

    if (memberSnap.exists()) {
      const role = memberSnap.data()?.role === 'owner' ? 'owner' : 'member';
      const freshShop = await getDoc(shopDocRef());
      const staffSnap = await getDocs(
        query(subCol('staffUsers'), where('shopId', '==', SHOP_ID), limit(25))
      ).catch(() => null);
      const hasAdminUser = Boolean(
        staffSnap?.docs.some((d) => d.data()?.role === 'admin' && d.data()?.active !== false)
      );
      return {
        authorized: true,
        isOwner: role === 'owner',
        adminClaimed: Boolean(freshShop.data()?.adminClaimed) && hasAdminUser,
      };
    }

    // Check if this Google email is in approvedEmails via deterministic doc ID (no composite index needed)
    const approvedId = sanitizeDocId(`email_${cleanEmail}`);
    const approvedRef = doc(db, 'shops', SHOP_ID, 'approvedEmails', approvedId);
    const approvedSnap = await getDoc(approvedRef).catch(() => null);
    if (approvedSnap && approvedSnap.exists() && approvedSnap.data()?.email?.toLowerCase() === cleanEmail) {
      await setDoc(memberRef, {
        shopId: SHOP_ID,
        uid,
        email,
        role: 'member',
        approvedEmailId: approvedSnap.id,
        createdAt: serverTimestamp(),
      });
      const freshShop = await getDoc(shopDocRef());
      return {
        authorized: true,
        isOwner: false,
        adminClaimed: Boolean(freshShop.data()?.adminClaimed),
      };
    }

    return { authorized: false, isOwner: false, adminClaimed: false };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `shops/${SHOP_ID}`);
  }
}

export async function getStaffUser(username: string): Promise<StaffUserDoc | null> {
  const normalized = username.trim().toLowerCase();
  const cleanId = sanitizeDocId(normalized);
  const ref = doc(db, 'shops', SHOP_ID, 'staffUsers', cleanId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Omit<StaffUserDoc, 'id'>) };
    }

    // Fallback: search staffUsers case-insensitively by username or displayName
    const allSnap = await getDocs(
      query(subCol('staffUsers'), where('shopId', '==', SHOP_ID), limit(50))
    );
    const match = allSnap.docs.find((d) => {
      const data = d.data();
      return (
        String(data.username || '').trim().toLowerCase() === normalized ||
        String(data.displayName || '').trim().toLowerCase() === normalized
      );
    });
    if (!match) return null;
    return { id: match.id, ...(match.data() as Omit<StaffUserDoc, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `shops/${SHOP_ID}/staffUsers/${cleanId}`);
  }
}

export async function createOrUpdateStaffUser(params: {
  username: string;
  displayName: string;
  role: 'admin' | 'staff';
  passwordHash: string;
  active?: boolean;
  isFirstAdminClaim?: boolean;
}): Promise<void> {
  const cleanId = sanitizeDocId(params.username.toLowerCase());
  const ref = doc(db, 'shops', SHOP_ID, 'staffUsers', cleanId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        displayName: params.displayName.trim().slice(0, 100),
        role: params.role,
        passwordHash: params.passwordHash,
        active: params.active ?? true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        shopId: SHOP_ID,
        username: cleanId,
        displayName: params.displayName.trim().slice(0, 100),
        role: params.role,
        passwordHash: params.passwordHash,
        active: params.active ?? true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (params.isFirstAdminClaim) {
      await updateDoc(shopDocRef(), {
        adminClaimed: true,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${SHOP_ID}/staffUsers/${cleanId}`);
  }
}

export async function updateStaffUserPasswordOrStatus(
  username: string,
  updates: { passwordHash?: string; active?: boolean; displayName?: string }
): Promise<void> {
  const cleanId = sanitizeDocId(username.toLowerCase());
  const ref = doc(db, 'shops', SHOP_ID, 'staffUsers', cleanId);
  try {
    await updateDoc(ref, {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${SHOP_ID}/staffUsers/${cleanId}`);
  }
}

export async function addApprovedGoogleEmail(email: string, addedByUid: string): Promise<void> {
  const cleanEmail = email.trim();
  const id = sanitizeDocId(`email_${cleanEmail.toLowerCase()}`);
  const ref = doc(db, 'shops', SHOP_ID, 'approvedEmails', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) return;
    await setDoc(ref, {
      shopId: SHOP_ID,
      email: cleanEmail,
      addedByUid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shops/${SHOP_ID}/approvedEmails/${id}`);
  }
}

export async function removeApprovedGoogleEmail(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'shops', SHOP_ID, 'approvedEmails', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `shops/${SHOP_ID}/approvedEmails/${id}`);
  }
}

export async function addCategory(name: string, createdBy: string): Promise<void> {
  const trimmed = name.trim().slice(0, 100);
  if (!trimmed) return;
  const id = sanitizeDocId(`cat_${trimmed.toLowerCase()}`);
  const ref = doc(db, 'shops', SHOP_ID, 'categories', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) return;
    await setDoc(ref, {
      shopId: SHOP_ID,
      name: trimmed,
      createdBy: createdBy.slice(0, 64),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shops/${SHOP_ID}/categories/${id}`);
  }
}

export async function saveProduct(
  product: {
    id?: string;
    category: string;
    brand: string;
    productName: string;
    buyingPrice: number;
    sellingPrice: number;
    stock: number;
    reorderThreshold: number;
    expiryDate: string;
    barcode?: string;
  },
  username: string
): Promise<{ id: string; barcode: string }> {
  const cleanCat = product.category.trim().slice(0, 100);
  const cleanBrand = product.brand.trim().slice(0, 100);
  const cleanName = product.productName.trim().slice(0, 160);
  const cleanBarcode =
    (product.barcode || '')
      .trim()
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, 64) || generateProductBarcode();

  // Ensure category also exists in shared categories collection
  await addCategory(cleanCat, username);

  if (product.id) {
    const ref = doc(db, 'shops', SHOP_ID, 'products', product.id);
    try {
      await updateDoc(ref, {
        category: cleanCat,
        brand: cleanBrand,
        productName: cleanName,
        buyingPrice: Math.max(0, Number(product.buyingPrice) || 0),
        sellingPrice: Math.max(0, Number(product.sellingPrice) || 0),
        stock: Math.max(0, Math.round(Number(product.stock) || 0)),
        reorderThreshold: Math.max(0, Math.round(Number(product.reorderThreshold) || 0)),
        expiryDate: (product.expiryDate || '').trim().slice(0, 20),
        barcode: cleanBarcode,
        updatedAt: serverTimestamp(),
      });
      return { id: product.id, barcode: cleanBarcode };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shops/${SHOP_ID}/products/${product.id}`);
    }
  } else {
    const id = makeRandomId('prod');
    const ref = doc(db, 'shops', SHOP_ID, 'products', id);
    try {
      await setDoc(ref, {
        shopId: SHOP_ID,
        category: cleanCat,
        brand: cleanBrand,
        productName: cleanName,
        buyingPrice: Math.max(0, Number(product.buyingPrice) || 0),
        sellingPrice: Math.max(0, Number(product.sellingPrice) || 0),
        stock: Math.max(0, Math.round(Number(product.stock) || 0)),
        reorderThreshold: Math.max(0, Math.round(Number(product.reorderThreshold) || 0)),
        expiryDate: (product.expiryDate || '').trim().slice(0, 20),
        barcode: cleanBarcode,
        lastSoldBy: '',
        createdBy: username.slice(0, 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { id, barcode: cleanBarcode };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `shops/${SHOP_ID}/products/${id}`);
    }
  }
}

export async function assignProductBarcode(
  productId: string,
  barcode: string
): Promise<string> {
  const cleanBarcode =
    barcode
      .trim()
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, 64) || generateProductBarcode();
  const ref = doc(db, 'shops', SHOP_ID, 'products', productId);
  try {
    await updateDoc(ref, {
      barcode: cleanBarcode,
      updatedAt: serverTimestamp(),
    });
    return cleanBarcode;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${SHOP_ID}/products/${productId}`);
  }
}

export async function adjustProductStock(
  productId: string,
  newStock: number
): Promise<void> {
  const ref = doc(db, 'shops', SHOP_ID, 'products', productId);
  try {
    await updateDoc(ref, {
      stock: Math.max(0, Math.round(newStock)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${SHOP_ID}/products/${productId}`);
  }
}

export async function deleteProduct(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'shops', SHOP_ID, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `shops/${SHOP_ID}/products/${productId}`);
  }
}

export async function recordSaleTransaction(params: {
  product: ProductDoc;
  quantity: number;
  paymentMode: 'cash' | 'due';
  customerName: string;
  customerPhone: string;
  paidNow: number;
  soldBy: string;
}): Promise<void> {
  const { product, quantity, paymentMode, customerName, customerPhone, paidNow, soldBy } = params;
  const qty = Math.max(1, Math.round(quantity));
  const totalAmount = Math.round(product.sellingPrice * qty);
  const actualPaid =
    paymentMode === 'cash'
      ? totalAmount
      : Math.min(totalAmount, Math.max(0, Math.round(paidNow)));
  const dueAmount = Math.max(0, totalAmount - actualPaid);
  const totalCost = Math.round(product.buyingPrice * qty);
  const realizedProfit = totalAmount - totalCost;
  const saleId = makeRandomId('sale');
  const ledgerId = makeRandomId('ledg');

  try {
    const batch = writeBatch(db);

    // 1. Update stock & lastSoldBy on product
    const prodRef = doc(db, 'shops', SHOP_ID, 'products', product.id);
    batch.update(prodRef, {
      stock: Math.max(0, product.stock - qty),
      lastSoldBy: soldBy.slice(0, 64),
      updatedAt: serverTimestamp(),
    });

    // 2. Create Sale record
    const saleRef = doc(db, 'shops', SHOP_ID, 'sales', saleId);
    batch.set(saleRef, {
      shopId: SHOP_ID,
      productId: product.id,
      productName: product.productName,
      category: product.category,
      brand: product.brand,
      quantity: qty,
      buyingPrice: product.buyingPrice,
      sellingPrice: product.sellingPrice,
      totalAmount,
      paidAmount: actualPaid,
      dueAmount,
      paymentMode,
      customerName: (customerName || 'Walk-in Customer').trim().slice(0, 120),
      customerPhone: (customerPhone || '').trim().slice(0, 30),
      soldBy: soldBy.slice(0, 64),
      createdAt: serverTimestamp(),
    });

    // 3. Create or update CustomerDue if dueAmount > 0
    if (dueAmount > 0) {
      const cleanName = (customerName || 'Customer').trim().slice(0, 120);
      const cleanPhone = (customerPhone || '').trim().slice(0, 30);
      const dueKey = sanitizeDocId(
        `due_${cleanPhone || cleanName.toLowerCase()}`
      );
      const dueRef = doc(db, 'shops', SHOP_ID, 'dues', dueKey);
      const existingDue = await getDoc(dueRef);
      if (existingDue.exists()) {
        batch.update(dueRef, {
          customerName: cleanName,
          customerPhone: cleanPhone || existingDue.data().customerPhone || '',
          totalDue: Number(existingDue.data().totalDue || 0) + dueAmount,
          lastUpdatedBy: soldBy.slice(0, 64),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(dueRef, {
          shopId: SHOP_ID,
          customerName: cleanName,
          customerPhone: cleanPhone,
          totalDue: dueAmount,
          lastUpdatedBy: soldBy.slice(0, 64),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // 4. Log cash received and profit in Ledger
    // For partial/due sales, profit realized proportionally or full sale profit when cash is collected;
    // here we record cash received as amount, and proportional realized profit on paid amount (remaining profit realized when due is collected).
    const paidRatio = totalAmount > 0 ? actualPaid / totalAmount : 1;
    const cashProfit = Math.round(realizedProfit * paidRatio);
    const ledgerRef = doc(db, 'shops', SHOP_ID, 'ledger', ledgerId);
    batch.set(ledgerRef, {
      shopId: SHOP_ID,
      type: 'sale',
      title: `${product.productName} × ${qty}${dueAmount > 0 ? ` (বাকি ₹${dueAmount})` : ''}`,
      amount: actualPaid,
      profitAmount: cashProfit,
      recordedBy: soldBy.slice(0, 64),
      relatedId: saleId,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${SHOP_ID}/sales/${saleId}`);
  }
}

export async function receiveDuePayment(params: {
  due: CustomerDueDoc;
  receivedAmount: number;
  recordedBy: string;
}): Promise<void> {
  const { due, receivedAmount, recordedBy } = params;
  const amount = Math.min(due.totalDue, Math.max(0, Math.round(receivedAmount)));
  if (amount <= 0) return;

  const remaining = Math.max(0, due.totalDue - amount);
  const dueRef = doc(db, 'shops', SHOP_ID, 'dues', due.id);
  const ledgerId = makeRandomId('ledg');
  const ledgerRef = doc(db, 'shops', SHOP_ID, 'ledger', ledgerId);

  try {
    const batch = writeBatch(db);
    if (remaining === 0) {
      batch.delete(dueRef);
    } else {
      batch.update(dueRef, {
        totalDue: remaining,
        lastUpdatedBy: recordedBy.slice(0, 64),
        updatedAt: serverTimestamp(),
      });
    }

    // Estimate 25% realized profit portion on recovered due
    const estimatedProfit = Math.round(amount * 0.25);
    batch.set(ledgerRef, {
      shopId: SHOP_ID,
      type: 'due_collection',
      title: `বাকি আদায় — ${due.customerName}`,
      amount,
      profitAmount: estimatedProfit,
      recordedBy: recordedBy.slice(0, 64),
      relatedId: due.id,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${SHOP_ID}/dues/${due.id}`);
  }
}

export async function addShopExpense(params: {
  title: string;
  amount: number;
  recordedBy: string;
}): Promise<void> {
  const amount = Math.max(0, Math.round(params.amount));
  if (!params.title.trim() || amount <= 0) return;
  const id = makeRandomId('exp');
  try {
    await setDoc(doc(db, 'shops', SHOP_ID, 'ledger', id), {
      shopId: SHOP_ID,
      type: 'expense',
      title: params.title.trim().slice(0, 200),
      amount,
      profitAmount: -amount,
      recordedBy: params.recordedBy.slice(0, 64),
      relatedId: '',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shops/${SHOP_ID}/ledger/${id}`);
  }
}

export async function seedMockData(username: string): Promise<void> {
  const sampleProducts = [
    { category: 'Lipsticks', brand: 'Lakme', productName: '9to5 Primer Matte Lipstick - Red Coat', buyingPrice: 310, sellingPrice: 499, stock: 14, reorderThreshold: 5, expiryDate: addDaysISO(95) },
    { category: 'Lipsticks', brand: 'Maybelline', productName: 'Color Sensational Creamy Matte - Touch of Spice', buyingPrice: 210, sellingPrice: 329, stock: 3, reorderThreshold: 6, expiryDate: addDaysISO(320) },
    { category: 'Eyeliner & Kajal', brand: 'Lakme', productName: 'Eyeconic Kajal Deep Black', buyingPrice: 125, sellingPrice: 195, stock: 22, reorderThreshold: 8, expiryDate: addDaysISO(450) },
    { category: 'Eyeliner & Kajal', brand: 'Sugar', productName: 'Eye Warned You So Double Matte Eyeliner', buyingPrice: 410, sellingPrice: 699, stock: 2, reorderThreshold: 4, expiryDate: addDaysISO(65) },
    { category: 'Perfumes & Deodorants', brand: 'Fogg', productName: 'Royal Fragrance Body Spray 150ml', buyingPrice: 155, sellingPrice: 245, stock: 18, reorderThreshold: 6, expiryDate: addDaysISO(540) },
    { category: 'Perfumes & Deodorants', brand: 'Yardley', productName: 'London Morning Dew Eau De Toilette', buyingPrice: 380, sellingPrice: 599, stock: 4, reorderThreshold: 5, expiryDate: addDaysISO(140) },
    { category: 'Creams & Facewash', brand: 'Nivea', productName: 'Soft Light Moisturizer Cream 100ml', buyingPrice: 135, sellingPrice: 210, stock: 15, reorderThreshold: 5, expiryDate: addDaysISO(-12) },
    { category: 'Earrings & Jewelry', brand: 'Zaveri Pearls', productName: 'Antique Gold Plated Jhumka Earrings', buyingPrice: 140, sellingPrice: 299, stock: 9, reorderThreshold: 4, expiryDate: '' },
    { category: 'Bangles & Bracelets', brand: 'Sukkhi', productName: 'Meenakari Gold Kundan Bangles Set', buyingPrice: 180, sellingPrice: 380, stock: 3, reorderThreshold: 5, expiryDate: '' },
    { category: 'Notebooks & Diaries', brand: 'Classmate', productName: 'Long Notebook Single Line 172 Pages', buyingPrice: 42, sellingPrice: 65, stock: 45, reorderThreshold: 15, expiryDate: '' },
    { category: 'Pens & Pencils', brand: 'Cello', productName: 'Butterflow Ball Pen Blue Pack of 10', buyingPrice: 68, sellingPrice: 100, stock: 30, reorderThreshold: 10, expiryDate: '' },
    { category: 'Office & Art Stationery', brand: 'Camlin', productName: 'Kokuyo Brush Pens 12 Shades Set', buyingPrice: 145, sellingPrice: 230, stock: 7, reorderThreshold: 5, expiryDate: '' },
  ];

  try {
    const existingCatSnap = await getDocs(
      query(subCol('categories'), where('shopId', '==', SHOP_ID), limit(100))
    );
    const existingCatIds = new Set(existingCatSnap.docs.map((d) => d.id));

    const batch = writeBatch(db);
    for (const cat of DEFAULT_CATEGORIES_AZ) {
      const catId = sanitizeDocId(`cat_${cat.toLowerCase()}`);
      if (!existingCatIds.has(catId)) {
        batch.set(doc(db, 'shops', SHOP_ID, 'categories', catId), {
          shopId: SHOP_ID,
          name: cat,
          createdBy: username.slice(0, 64),
          createdAt: serverTimestamp(),
        });
      }
    }

    const createdProdIds: { id: string; item: (typeof sampleProducts)[0] }[] = [];
    for (let idx = 0; idx < sampleProducts.length; idx++) {
      const item = sampleProducts[idx];
      const id = makeRandomId('prod');
      createdProdIds.push({ id, item });
      const seedBarcode = `89${Date.now().toString().slice(-5)}${String(idx + 11).padStart(2, '0')}${Math.floor(100 + Math.random() * 900)}`;
      batch.set(doc(db, 'shops', SHOP_ID, 'products', id), {
        shopId: SHOP_ID,
        ...item,
        barcode: seedBarcode,
        lastSoldBy: username,
        createdBy: username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Add 3 sample sales
    const sampleSales = [
      { idx: 0, qty: 2, mode: 'cash' as const, cust: 'Ananya Sen', phone: '9830112233', paid: 998 },
      { idx: 7, qty: 1, mode: 'due' as const, cust: 'Moumita Das', phone: '9831445566', paid: 100 },
      { idx: 9, qty: 5, mode: 'cash' as const, cust: 'Walk-in Customer', phone: '', paid: 325 },
    ];

    for (const s of sampleSales) {
      const target = createdProdIds[s.idx];
      const total = target.item.sellingPrice * s.qty;
      const due = Math.max(0, total - s.paid);
      const profit = Math.round((target.item.sellingPrice - target.item.buyingPrice) * s.qty * (s.paid / total));
      const saleId = makeRandomId('sale');
      batch.set(doc(db, 'shops', SHOP_ID, 'sales', saleId), {
        shopId: SHOP_ID,
        productId: target.id,
        productName: target.item.productName,
        category: target.item.category,
        brand: target.item.brand,
        quantity: s.qty,
        buyingPrice: target.item.buyingPrice,
        sellingPrice: target.item.sellingPrice,
        totalAmount: total,
        paidAmount: s.paid,
        dueAmount: due,
        paymentMode: s.mode,
        customerName: s.cust,
        customerPhone: s.phone,
        soldBy: username,
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'shops', SHOP_ID, 'ledger', makeRandomId('ledg')), {
        shopId: SHOP_ID,
        type: 'sale',
        title: `${target.item.productName} × ${s.qty}${due > 0 ? ` (বাকি ₹${due})` : ''}`,
        amount: s.paid,
        profitAmount: profit,
        recordedBy: username,
        relatedId: saleId,
        createdAt: serverTimestamp(),
      });

      if (due > 0) {
        const dueKey = sanitizeDocId(`due_${s.phone}`);
        const dueRef = doc(db, 'shops', SHOP_ID, 'dues', dueKey);
        const existingDue = await getDoc(dueRef);
        if (existingDue.exists()) {
          batch.update(dueRef, {
            customerName: s.cust,
            customerPhone: s.phone,
            totalDue: Number(existingDue.data().totalDue || 0) + due,
            lastUpdatedBy: username.slice(0, 64),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(dueRef, {
            shopId: SHOP_ID,
            customerName: s.cust,
            customerPhone: s.phone,
            totalDue: due,
            lastUpdatedBy: username.slice(0, 64),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    batch.set(doc(db, 'shops', SHOP_ID, 'ledger', makeRandomId('exp')), {
      shopId: SHOP_ID,
      type: 'expense',
      title: 'দোকানের প্যাকেজিং ও ক্যারি ব্যাগ',
      amount: 350,
      profitAmount: -350,
      recordedBy: username,
      relatedId: '',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${SHOP_ID}/seedMockData`);
  }
}

export async function resetAllShopData(username: string): Promise<void> {
  const collections = ['products', 'sales', 'dues', 'ledger', 'categories'];
  try {
    for (const colName of collections) {
      const snap = await getDocs(query(subCol(colName), where('shopId', '==', SHOP_ID), limit(500)));
      if (!snap.empty) {
        let batch = writeBatch(db);
        let count = 0;
        for (const d of snap.docs) {
          batch.delete(d.ref);
          count++;
          if (count >= 400) {
            await batch.commit();
            batch = writeBatch(db);
            count = 0;
          }
        }
        if (count > 0) await batch.commit();
      }
    }

    // Restore clean default A-Z English categories so the store remains immediately usable
    const batch = writeBatch(db);
    for (const cat of DEFAULT_CATEGORIES_AZ) {
      const catId = sanitizeDocId(`cat_${cat.toLowerCase()}`);
      batch.set(doc(db, 'shops', SHOP_ID, 'categories', catId), {
        shopId: SHOP_ID,
        name: cat,
        createdBy: username,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `shops/${SHOP_ID}/reset`);
  }
}

export async function restoreFromBackupJson(
  payload: {
    categories?: Array<{ name: string }>;
    products?: Array<Partial<ProductDoc>>;
  },
  username: string
): Promise<void> {
  try {
    const existingCatSnap = await getDocs(
      query(subCol('categories'), where('shopId', '==', SHOP_ID), limit(100))
    );
    const existingCatIds = new Set(existingCatSnap.docs.map((d) => d.id));
    const batch = writeBatch(db);
    if (Array.isArray(payload.categories)) {
      for (const c of payload.categories.slice(0, 60)) {
        if (c?.name && typeof c.name === 'string') {
          const catId = sanitizeDocId(`cat_${c.name.toLowerCase()}`);
          if (!existingCatIds.has(catId)) {
            existingCatIds.add(catId);
            batch.set(doc(db, 'shops', SHOP_ID, 'categories', catId), {
              shopId: SHOP_ID,
              name: c.name.trim().slice(0, 100),
              createdBy: username.slice(0, 64),
              createdAt: serverTimestamp(),
            });
          }
        }
      }
    }
    if (Array.isArray(payload.products)) {
      for (const p of payload.products.slice(0, 200)) {
        if (p?.productName && p?.category) {
          const id = makeRandomId('prod');
          const restoredBarcode =
            String(p.barcode || '')
              .trim()
              .replace(/[^a-zA-Z0-9_\-]/g, '')
              .slice(0, 64) || generateProductBarcode();
          batch.set(doc(db, 'shops', SHOP_ID, 'products', id), {
            shopId: SHOP_ID,
            category: String(p.category).trim().slice(0, 100),
            brand: String(p.brand || 'Generic').trim().slice(0, 100),
            productName: String(p.productName).trim().slice(0, 160),
            buyingPrice: Math.max(0, Number(p.buyingPrice) || 0),
            sellingPrice: Math.max(0, Number(p.sellingPrice) || 0),
            stock: Math.max(0, Math.round(Number(p.stock) || 0)),
            reorderThreshold: Math.max(0, Math.round(Number(p.reorderThreshold) || 3)),
            expiryDate: String(p.expiryDate || '').trim().slice(0, 20),
            barcode: restoredBarcode,
            lastSoldBy: String(p.lastSoldBy || '').slice(0, 64),
            createdBy: username.slice(0, 64),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${SHOP_ID}/restore`);
  }
}

export function subscribeShopCollection<T extends { id: string }>(
  collectionName: string,
  onData: (items: T[]) => void,
  orderField?: string
): Unsubscribe {
  const path = `shops/${SHOP_ID}/${collectionName}`;
  const q = query(subCol(collectionName), where('shopId', '==', SHOP_ID), limit(400));

  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<T, 'id'>),
      })) as T[];

      if (orderField) {
        rows.sort((a, b) => {
          const valA = (a as Record<string, unknown>)[orderField] as { seconds?: number } | undefined;
          const valB = (b as Record<string, unknown>)[orderField] as { seconds?: number } | undefined;
          const secA = valA?.seconds ?? 0;
          const secB = valB?.seconds ?? 0;
          return secB - secA;
        });
      }

      onData(rows);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export type ShopCollectionsBundle = {
  categories: CategoryDoc[];
  products: ProductDoc[];
  sales: SaleDoc[];
  dues: CustomerDueDoc[];
  ledger: LedgerEntryDoc[];
  staffUsers: StaffUserDoc[];
  approvedEmails: ApprovedEmailDoc[];
};
