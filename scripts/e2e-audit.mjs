/**
 * Computer Parts Inventory & Business Management System
 * Comprehensive End-to-End Verification & Audit Test Suite
 */

const BASE_URL = 'http://localhost:5000';

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m',
};

const results = [];

function assert(condition, testName, details = '') {
  if (condition) {
    console.log(`${colors.green}✔ PASS${colors.reset} - ${testName}`);
    results.push({ name: testName, status: 'PASS', details });
  } else {
    console.error(`${colors.red}✘ FAIL${colors.reset} - ${testName}: ${details}`);
    results.push({ name: testName, status: 'FAIL', details });
  }
}

async function api(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, data, headers: res.headers, setCookie };
}

async function runE2EAudit() {
  console.log(`\n${colors.bold}${colors.cyan}====================================================${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan}  COMPUTER PARTS INVENTORY BACKEND E2E AUDIT SUITE  ${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan}====================================================${colors.reset}\n`);

  const ts = Date.now();
  const ownerEmail = `qa_owner_${ts}@teststore.com`;
  const testPassword = 'Password123!';

  let ownerToken = '';
  let createdProductId = '';
  let createdSupplierId = '';
  let createdCustomerId = '';
  let createdSaleId = '';
  let createdPurchaseId = '';
  let newStockItemId = '';
  let usedStockItemId = '';

  // ----------------------------------------------------
  // TEST 1: Health & 404 Verification
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 1] System Health & Route 404 Verification ---${colors.reset}`);
  {
    const health = await api('/health');
    assert(health.status === 200 && health.data.status === 'healthy', 'GET /health returns 200 with status=healthy', JSON.stringify(health.data));

    const notFound = await api(`/api/v1/non-existent-route-${ts}`);
    assert(
      notFound.status === 404 && notFound.data.success === false,
      'Unknown route returns 404 JSON with success=false',
      JSON.stringify(notFound.data)
    );
  }

  // ----------------------------------------------------
  // TEST 2: User Registration & Login (OWNER)
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 2] Auth, JWT Cookies & Session Management ---${colors.reset}`);
  {
    // Register OWNER
    const regOwner = await api('/api/v1/auth/register', {
      method: 'POST',
      body: { name: 'Audit Owner', email: ownerEmail, password: testPassword },
    });
    assert(regOwner.status === 201 && regOwner.data.success, 'Register OWNER returns 201', JSON.stringify(regOwner.data));
    assert(regOwner.data.data.role === 'OWNER', 'Registered user assigned OWNER role');

    // Login OWNER
    const loginOwner = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { email: ownerEmail, password: testPassword },
    });
    assert(loginOwner.status === 200 && loginOwner.data.data.accessToken, 'Login OWNER returns 200 & JWT', JSON.stringify(loginOwner.data));
    assert(loginOwner.setCookie && loginOwner.setCookie.includes('accessToken'), 'Login sets httpOnly accessToken cookie');
    assert(loginOwner.setCookie && loginOwner.setCookie.includes('refreshToken'), 'Login sets httpOnly refreshToken cookie');
    ownerToken = loginOwner.data.data.accessToken;
  }

  // ----------------------------------------------------
  // TEST 3: Auth Guard Enforcement
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 3] Auth Guard Enforcement on Protected Routes ---${colors.reset}`);
  {
    const unauthDash = await api('/api/v1/reports/dashboard');
    assert(unauthDash.status === 401, 'Unauthenticated request blocked from GET /api/v1/reports/dashboard (401 Unauthorized)', `Got status ${unauthDash.status}`);

    // OWNER can access reports dashboard
    const ownerDash = await api('/api/v1/reports/dashboard', { token: ownerToken });
    assert(ownerDash.status === 200, 'OWNER successfully accesses GET /api/v1/reports/dashboard (200 OK)');
  }

  // ----------------------------------------------------
  // TEST 4: Create Product, Supplier, Customer
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 4] Product, Supplier & Customer Creation ---${colors.reset}`);
  {
    const prodRes = await api('/api/v1/products', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: `Corsair Vengeance DDR5 32GB 6000MHz ${ts}`,
        category: 'RAM',
        brand: 'Corsair',
        model: 'CMK32GX5M2B6000C30',
        description: 'High performance gaming RAM kit',
      },
    });
    assert(prodRes.status === 201 && prodRes.data.data?.id, 'POST /api/v1/products created successfully', JSON.stringify(prodRes.data));
    createdProductId = prodRes.data.data.id;

    const suppRes = await api('/api/v1/suppliers', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: `Star Tech Distribution ${ts}`,
        phone: `+88017${String(ts).slice(-8)}`,
        email: `distributor_${ts}@startech.com`,
        address: 'Dhaka Multiplan Center, Level 4',
      },
    });
    assert(suppRes.status === 201 && suppRes.data.data?.id, 'POST /api/v1/suppliers created successfully', JSON.stringify(suppRes.data));
    createdSupplierId = suppRes.data.data.id;

    const custRes = await api('/api/v1/customers', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: `Prem Gaming Cafe ${ts}`,
        phone: `+88018${String(ts).slice(-8)}`,
        email: `client_${ts}@premcafe.com`,
        address: 'Banani, Dhaka',
      },
    });
    assert(custRes.status === 201 && custRes.data.data?.id, 'POST /api/v1/customers created successfully', JSON.stringify(custRes.data));
    createdCustomerId = custRes.data.data.id;
  }

  // ----------------------------------------------------
  // TEST 5: Purchase with NEW & USED Quantity Stock & Supplier Due
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 5] Purchase with Quantity Stock & Supplier Due Tracking ---${colors.reset}`);
  {
    const purchaseRes = await api('/api/v1/purchases', {
      method: 'POST',
      token: ownerToken,
      body: {
        supplierId: createdSupplierId,
        invoiceNumber: `SUP-INV-${ts}`,
        paidAmount: 10000,
        paymentMethod: 'BANK',
        notes: 'Stock procurement for Q4',
        items: [
          {
            productId: createdProductId,
            quantity: 2,
            condition: 'NEW',
            purchasePrice: 12000,
          },
          {
            productId: createdProductId,
            quantity: 1,
            condition: 'USED',
            purchasePrice: 8000,
          },
        ],
      },
    });
    assert(purchaseRes.status === 201 && purchaseRes.data.success, 'POST /api/v1/purchases creates atomic purchase with quantity items', JSON.stringify(purchaseRes.data));
    createdPurchaseId = purchaseRes.data.data.id;
    const totalPurchaseCost = purchaseRes.data.data.totalAmount;
    assert(Number(totalPurchaseCost) === 32000, `Total purchase cost equals sum of (price*qty): expected 32000, got ${totalPurchaseCost}`);
    assert(Number(purchaseRes.data.data.dueAmount) === 22000, `Initial purchase dueAmount = 22000 (actual: ${purchaseRes.data.data.dueAmount})`);
    assert(purchaseRes.data.data.status === 'PARTIAL', `Initial purchase status = PARTIAL (actual: ${purchaseRes.data.data.status})`);

    // Settle partial supplier due (12000 -> remaining 10000)
    const supPayRes = await api('/api/v1/supplier-payments', {
      method: 'POST',
      token: ownerToken,
      body: {
        purchaseId: createdPurchaseId,
        amount: 12000,
        paymentMethod: 'CASH',
        notes: 'Supplier installment payment',
      },
    });
    assert(supPayRes.status === 201 && supPayRes.data.success, 'POST /api/v1/supplier-payments records supplier due payment', JSON.stringify(supPayRes.data));
    assert(Number(supPayRes.data.data.updatedPurchase.dueAmount) === 10000, `Updated purchase dueAmount = 10000 (actual: ${supPayRes.data.data.updatedPurchase.dueAmount})`);

    // Overpayment check
    const supOverpay = await api('/api/v1/supplier-payments', {
      method: 'POST',
      token: ownerToken,
      body: {
        purchaseId: createdPurchaseId,
        amount: 15000,
        paymentMethod: 'CASH',
      },
    });
    assert(supOverpay.status === 400, 'Supplier payment exceeding remaining due fails with 400 Bad Request', supOverpay.data.message);

    // Verify Inventory Filtering: condition=NEW
    const invNew = await api(`/api/v1/inventory?condition=NEW&productId=${createdProductId}`, { token: ownerToken });
    const newEntry = invNew.data.data.find((i) => i.condition === 'NEW');
    assert(Boolean(newEntry && newEntry.quantity === 2), 'GET /api/v1/inventory?condition=NEW returns quantity=2 entry');
    newStockItemId = newEntry?.id || '';

    // Verify Inventory Filtering: condition=USED
    const invUsed = await api(`/api/v1/inventory?condition=USED&productId=${createdProductId}`, { token: ownerToken });
    const usedEntry = invUsed.data.data.find((i) => i.condition === 'USED');
    assert(Boolean(usedEntry && usedEntry.quantity === 1), 'GET /api/v1/inventory?condition=USED returns quantity=1 entry');
    usedStockItemId = usedEntry?.id || '';
  }

  // ----------------------------------------------------
  // TEST 6: Sale with Discount, Due & Atomic Quantity Deduction
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 6] Sale, Invoice Creation, Due Calculation & Quantity Deduction ---${colors.reset}`);
  {
    const saleRes = await api('/api/v1/sales', {
      method: 'POST',
      token: ownerToken,
      body: {
        customerId: createdCustomerId,
        discount: 1000,
        paidAmount: 10000,
        paymentMethod: 'BKASH',
        notes: 'Sold to Prem Gaming Cafe with 1000tk loyalty discount',
        items: [
          {
            inventoryItemId: newStockItemId,
            quantity: 1,
            salePrice: 15000,
          },
        ],
      },
    });

    assert(saleRes.status === 201 && saleRes.data.success, 'POST /api/v1/sales creates atomic sale invoice', JSON.stringify(saleRes.data));
    createdSaleId = saleRes.data.data.id;
    const sale = saleRes.data.data;
    assert(Number(sale.subTotal) === 15000, `Invoice subTotal = 15000 (actual: ${sale.subTotal})`);
    assert(Number(sale.discount) === 1000, `Invoice discount = 1000 (actual: ${sale.discount})`);
    assert(Number(sale.totalAmount) === 14000, `Invoice totalAmount = 14000 (actual: ${sale.totalAmount})`);
    assert(Number(sale.paidAmount) === 10000, `Invoice paidAmount = 10000 (actual: ${sale.paidAmount})`);
    assert(Number(sale.dueAmount) === 4000, `Invoice dueAmount = 4000 (actual: ${sale.dueAmount})`);

    // Attempting to sell more than remaining stock (1 left) fails with 400
    const oversell = await api('/api/v1/sales', {
      method: 'POST',
      token: ownerToken,
      body: {
        customerId: createdCustomerId,
        paidAmount: 0,
        items: [{ inventoryItemId: newStockItemId, quantity: 5, salePrice: 15000 }],
      },
    });
    assert(oversell.status === 400, 'Attempt to oversell beyond available quantity fails with 400 Bad Request', oversell.data.message);
  }

  // ----------------------------------------------------
  // TEST 7: Due Payment & Customer Balance Update
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 7] Due Payment Collection & Customer Balance Verification ---${colors.reset}`);
  {
    // Customer pays 2500 out of 4000 remaining due
    const payRes = await api('/api/v1/payments', {
      method: 'POST',
      token: ownerToken,
      body: {
        saleId: createdSaleId,
        amount: 2500,
        paymentMethod: 'CASH',
        notes: 'Partial due recovery',
      },
    });

    assert(payRes.status === 201 && payRes.data.success, 'POST /api/v1/payments records due payment', JSON.stringify(payRes.data));
    const updatedInvoice = payRes.data.data.updatedInvoice;
    assert(Number(updatedInvoice.paidAmount) === 12500, `Updated invoice paidAmount = 12500 (actual: ${updatedInvoice.paidAmount})`);
    assert(Number(updatedInvoice.dueAmount) === 1500, `Updated invoice dueAmount = 1500 (actual: ${updatedInvoice.dueAmount})`);

    // Verify customer balance reflects the updated due
    const customerRes = await api(`/api/v1/customers/${createdCustomerId}`, { token: ownerToken });
    assert(customerRes.status === 200, 'GET /api/v1/customers/:id returns 200');
    assert(Number(customerRes.data.data.totalDue) === 1500, `Customer totalDue dynamically calculated as 1500 (actual: ${customerRes.data.data.totalDue})`);

    // Verify attempting to overpay remaining due fails
    const overpayment = await api('/api/v1/payments', {
      method: 'POST',
      token: ownerToken,
      body: {
        saleId: createdSaleId,
        amount: 2000, // Remaining due is only 1500
        paymentMethod: 'CASH',
      },
    });
    assert(overpayment.status === 400, 'Payment exceeding remaining due fails with 400 Bad Request', overpayment.data.message);
  }

  // ----------------------------------------------------
  // TEST 8: Expense & Financial Reports (Dashboard + P&L Math)
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 8] Expenses & Financial Reports Mathematical Audit ---${colors.reset}`);
  {
    const expenseAmount = 750;
    const expenseRes = await api('/api/v1/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        title: `Shop Fiber Internet Bill ${ts}`,
        category: 'UTILITY',
        amount: expenseAmount,
        notes: 'Monthly ISP bill',
      },
    });
    assert(expenseRes.status === 201 && expenseRes.data.success, 'POST /api/v1/expenses records expense successfully', JSON.stringify(expenseRes.data));

    // OWNER calls Profit & Loss report
    const plRes = await api('/api/v1/reports/profit-loss', { token: ownerToken });
    assert(plRes.status === 200 && plRes.data.success, 'GET /api/v1/reports/profit-loss returns 200 OK');
    const summary = plRes.data.data.summary;

    console.log(`\n${colors.yellow}Financial Report Figures:${colors.reset}`);
    console.log(`  - Total Gross Sales:   ৳${summary.totalGrossSales}`);
    console.log(`  - Total Discounts:     ৳${summary.totalDiscount}`);
    console.log(`  - Net Sales:           ৳${summary.netSales}`);
    console.log(`  - Cost of Goods Sold:  ৳${summary.costOfGoodsSold}`);
    console.log(`  - Gross Profit:        ৳${summary.grossProfit}`);
    console.log(`  - Total Expenses:      ৳${summary.totalExpenses}`);
    console.log(`  - Net Profit:          ৳${summary.netProfit}\n`);

    // MATHEMATICAL AUDIT:
    // 1. netSales = totalGrossSales - totalDiscount
    const mathNetSalesValid = summary.netSales === summary.totalGrossSales - summary.totalDiscount;
    assert(mathNetSalesValid, `Mathematical Check: Net Sales (৳${summary.netSales}) = Gross Sales (৳${summary.totalGrossSales}) - Discounts (৳${summary.totalDiscount})`);

    // 2. grossProfit = netSales - costOfGoodsSold
    const mathGrossProfitValid = summary.grossProfit === summary.netSales - summary.costOfGoodsSold;
    assert(mathGrossProfitValid, `Mathematical Check: Gross Profit (৳${summary.grossProfit}) = Net Sales (৳${summary.netSales}) - COGS (৳${summary.costOfGoodsSold})`);

    // 3. netProfit = grossProfit - totalExpenses
    const mathNetProfitValid = summary.netProfit === summary.grossProfit - summary.totalExpenses;
    assert(mathNetProfitValid, `Mathematical Check: Net Profit (৳${summary.netProfit}) = Gross Profit (৳${summary.grossProfit}) - Expenses (৳${summary.totalExpenses})`);

    // Verify Dashboard Summary
    const dashRes = await api('/api/v1/reports/dashboard', { token: ownerToken });
    assert(dashRes.status === 200 && dashRes.data.success, 'GET /api/v1/reports/dashboard returns 200 OK');
    const d = dashRes.data.data;
    assert(d.stock && d.stock.totalAvailableUnits >= 1, `Stock Valuation includes available used unit (Available units: ${d.stock.totalAvailableUnits})`);
    assert(d.sales && d.sales.totalRevenue >= 14000, `Dashboard reports total revenue >= 14000 (actual: ${d.sales.totalRevenue})`);
    assert(d.expenses && d.expenses.totalExpenses >= 750, `Dashboard reports total expenses >= 750 (actual: ${d.expenses.totalExpenses})`);
  }

  // ----------------------------------------------------
  // TEST 9: Session Limit & Logout Verification
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 9] Session Invalidation & Logout Security Audit ---${colors.reset}`);
  {
    // Get active sessions for OWNER
    const sessRes = await api('/api/v1/auth/sessions', { token: ownerToken });
    assert(sessRes.status === 200 && Array.isArray(sessRes.data.data), 'GET /api/v1/auth/sessions returns active device list');

    // Call logout for OWNER
    const logoutRes = await api('/api/v1/auth/logout', {
      method: 'POST',
      token: ownerToken,
    });
    assert(logoutRes.status === 200 && logoutRes.data.success, 'POST /api/v1/auth/logout successfully revokes active session');

    // Attempting to use the revoked token should fail with 401
    const postLogoutAccess = await api('/api/v1/auth/me', { token: ownerToken });
    assert(postLogoutAccess.status === 401, 'Revoked token rejected with 401 Unauthorized', postLogoutAccess.data.message);
  }

  // ----------------------------------------------------
  // SUMMARY REPORT
  // ----------------------------------------------------
  console.log(`\n${colors.bold}${colors.cyan}====================================================${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan}             E2E AUDIT SUMMARY REPORT               ${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan}====================================================${colors.reset}\n`);

  const total = results.length;
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;

  console.log(`Total Assertions Checked: ${colors.bold}${total}${colors.reset}`);
  console.log(`Passed:                   ${colors.green}${colors.bold}${passed}${colors.reset}`);
  console.log(`Failed:                   ${failed === 0 ? colors.green : colors.red}${colors.bold}${failed}${colors.reset}\n`);

  if (failed > 0) {
    console.error(`${colors.red}${colors.bold}FAILURES ENCOUNTERED:${colors.reset}`);
    results.filter((r) => r.status === 'FAIL').forEach((f) => console.error(`  - ${f.name}: ${f.details}`));
    process.exit(1);
  } else {
    console.log(`${colors.green}${colors.bold}ALL END-TO-END VERIFICATION TESTS PASSED SUCCESSFULLY!${colors.reset}\n`);
    process.exit(0);
  }
}

runE2EAudit().catch((err) => {
  console.error('Fatal error during E2E audit:', err);
  process.exit(1);
});
