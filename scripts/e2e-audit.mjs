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
  const staffEmail = `qa_staff_${ts}@teststore.com`;
  const testPassword = 'Password123!';

  let ownerToken = '';
  let staffToken = '';
  let createdProductId = '';
  let createdSupplierId = '';
  let createdCustomerId = '';
  let createdSaleId = '';
  let newSerialNumber = `SN-RAM-NEW-${ts}`;
  let usedSerialNumber = `SN-RAM-USD-${ts}`;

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
  // TEST 2: User Registration & Login (OWNER & STAFF)
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 2] Auth, JWT Cookies & Session Management ---${colors.reset}`);
  {
    // Register OWNER
    const regOwner = await api('/api/v1/auth/register', {
      method: 'POST',
      body: { name: 'Audit Owner', email: ownerEmail, password: testPassword, role: 'OWNER' },
    });
    assert(regOwner.status === 201 && regOwner.data.success, 'Register OWNER returns 201', JSON.stringify(regOwner.data));

    // Register STAFF
    const regStaff = await api('/api/v1/auth/register', {
      method: 'POST',
      body: { name: 'Audit Staff', email: staffEmail, password: testPassword, role: 'STAFF' },
    });
    assert(regStaff.status === 201 && regStaff.data.success, 'Register STAFF returns 201', JSON.stringify(regStaff.data));

    // Login OWNER
    const loginOwner = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { email: ownerEmail, password: testPassword },
    });
    assert(loginOwner.status === 200 && loginOwner.data.data.accessToken, 'Login OWNER returns 200 & JWT', JSON.stringify(loginOwner.data));
    assert(loginOwner.setCookie && loginOwner.setCookie.includes('accessToken'), 'Login sets httpOnly accessToken cookie');
    assert(loginOwner.setCookie && loginOwner.setCookie.includes('refreshToken'), 'Login sets httpOnly refreshToken cookie');
    ownerToken = loginOwner.data.data.accessToken;

    // Login STAFF
    const loginStaff = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { email: staffEmail, password: testPassword },
    });
    assert(loginStaff.status === 200 && loginStaff.data.data.accessToken, 'Login STAFF returns 200 & JWT', JSON.stringify(loginStaff.data));
    staffToken = loginStaff.data.data.accessToken;
  }

  // ----------------------------------------------------
  // TEST 3: RBAC (Role-Based Access Control)
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 3] RBAC Enforcement on Protected Routes ---${colors.reset}`);
  {
    const staffDash = await api('/api/v1/reports/dashboard', { token: staffToken });
    assert(staffDash.status === 403, 'STAFF blocked from GET /api/v1/reports/dashboard (403 Forbidden)', `Got status ${staffDash.status}`);

    const staffPL = await api('/api/v1/reports/profit-loss', { token: staffToken });
    assert(staffPL.status === 403, 'STAFF blocked from GET /api/v1/reports/profit-loss (403 Forbidden)', `Got status ${staffPL.status}`);

    // STAFF attempting DELETE product
    const staffDelete = await api('/api/v1/products/00000000-0000-0000-0000-000000000000', {
      method: 'DELETE',
      token: staffToken,
    });
    assert(staffDelete.status === 403, 'STAFF blocked from DELETE /api/v1/products/:id (403 Forbidden)', `Got status ${staffDelete.status}`);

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
      token: staffToken,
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
      token: staffToken,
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
      token: staffToken,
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
  // TEST 5: Purchase with NEW & USED Units & Serial Numbers
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 5] Purchase with Multi-Condition Serial Tracking ---${colors.reset}`);
  {
    const purchaseRes = await api('/api/v1/purchases', {
      method: 'POST',
      token: staffToken,
      body: {
        supplierId: createdSupplierId,
        invoiceNumber: `SUP-INV-${ts}`,
        notes: 'Stock procurement for Q4',
        items: [
          {
            productId: createdProductId,
            serialNumber: newSerialNumber,
            condition: 'NEW',
            purchasePrice: 12000,
            warrantyDays: 1095, // 3 years
          },
          {
            productId: createdProductId,
            serialNumber: usedSerialNumber,
            condition: 'USED',
            purchasePrice: 8000,
            warrantyDays: 90, // 3 months
          },
        ],
      },
    });
    assert(purchaseRes.status === 201 && purchaseRes.data.success, 'POST /api/v1/purchases creates atomic purchase with 2 serial items', JSON.stringify(purchaseRes.data));
    const totalPurchaseCost = purchaseRes.data.data.totalAmount;
    assert(Number(totalPurchaseCost) === 20000, `Total purchase cost equals sum of units: expected 20000, got ${totalPurchaseCost}`);

    // Verify Inventory Filtering: condition=NEW
    const invNew = await api(`/api/v1/inventory?condition=NEW&productId=${createdProductId}`, { token: staffToken });
    const foundNew = invNew.data.data.some((i) => i.serialNumber === newSerialNumber && i.condition === 'NEW');
    assert(foundNew, 'GET /api/v1/inventory?condition=NEW correctly filters NEW serial item');

    // Verify Inventory Filtering: condition=USED
    const invUsed = await api(`/api/v1/inventory?condition=USED&productId=${createdProductId}`, { token: staffToken });
    const foundUsed = invUsed.data.data.some((i) => i.serialNumber === usedSerialNumber && i.condition === 'USED');
    assert(foundUsed, 'GET /api/v1/inventory?condition=USED correctly filters USED serial item');

    // Verify Inventory Filtering: status=AVAILABLE
    const invAvail = await api(`/api/v1/inventory?status=AVAILABLE&productId=${createdProductId}`, { token: staffToken });
    const bothAvail = invAvail.data.data.filter((i) => i.serialNumber === newSerialNumber || i.serialNumber === usedSerialNumber);
    assert(bothAvail.length === 2 && bothAvail.every((i) => i.status === 'AVAILABLE'), 'Both units verified with status=AVAILABLE');

    // Verify Single Serial Lookup
    const serialLookup = await api(`/api/v1/inventory/serial/${newSerialNumber}`, { token: staffToken });
    assert(
      serialLookup.status === 200 && serialLookup.data.data.serialNumber === newSerialNumber,
      `GET /api/v1/inventory/serial/:serialNumber returns accurate details for ${newSerialNumber}`,
      JSON.stringify(serialLookup.data.data)
    );
  }

  // ----------------------------------------------------
  // TEST 6: Sale with Discount, Due & Duplicate Serial Prevention
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 6] Sale, Invoice Creation, Due Calculation & Serial Locking ---${colors.reset}`);
  {
    // Selling the NEW unit:
    // unitCost = 12000
    // salePrice = 15000
    // discount = 1000
    // totalAmount = 14000
    // paidAmount = 10000
    // dueAmount = 4000
    const saleRes = await api('/api/v1/sales', {
      method: 'POST',
      token: staffToken,
      body: {
        customerId: createdCustomerId,
        discount: 1000,
        paidAmount: 10000,
        paymentMethod: 'BKASH',
        notes: 'Sold to Prem Gaming Cafe with 1000tk loyalty discount',
        items: [
          {
            serialNumber: newSerialNumber,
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

    // Verify unit status transitioned to SOLD
    const lookupSold = await api(`/api/v1/inventory/serial/${newSerialNumber}`, { token: staffToken });
    assert(lookupSold.data.data.status === 'SOLD', `Sold item status transitioned from AVAILABLE to SOLD (actual: ${lookupSold.data.data.status})`);

    // ATTEMPT TO SELL THE SAME SERIAL NUMBER AGAIN -> EXPECT 400
    const duplicateSale = await api('/api/v1/sales', {
      method: 'POST',
      token: staffToken,
      body: {
        customerId: createdCustomerId,
        paidAmount: 15000,
        items: [{ serialNumber: newSerialNumber, salePrice: 15000 }],
      },
    });
    assert(duplicateSale.status === 400, 'Attempt to sell already SOLD serial number fails with 400 Bad Request', duplicateSale.data.message);
  }

  // ----------------------------------------------------
  // TEST 7: Due Payment & Customer Balance Update
  // ----------------------------------------------------
  console.log(`\n${colors.bold}--- [TEST 7] Due Payment Collection & Customer Balance Verification ---${colors.reset}`);
  {
    // Customer pays 2500 out of 4000 remaining due
    const payRes = await api('/api/v1/payments', {
      method: 'POST',
      token: staffToken,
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
    const customerRes = await api(`/api/v1/customers/${createdCustomerId}`, { token: staffToken });
    assert(customerRes.status === 200, 'GET /api/v1/customers/:id returns 200');
    assert(Number(customerRes.data.data.totalDue) === 1500, `Customer totalDue dynamically calculated as 1500 (actual: ${customerRes.data.data.totalDue})`);

    // Verify attempting to overpay remaining due fails
    const overpayment = await api('/api/v1/payments', {
      method: 'POST',
      token: staffToken,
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
      token: staffToken,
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
    // Get active sessions for STAFF
    const sessRes = await api('/api/v1/auth/sessions', { token: staffToken });
    assert(sessRes.status === 200 && Array.isArray(sessRes.data.data), 'GET /api/v1/auth/sessions returns active device list');

    // Call logout for STAFF
    const logoutRes = await api('/api/v1/auth/logout', {
      method: 'POST',
      token: staffToken,
    });
    assert(logoutRes.status === 200 && logoutRes.data.success, 'POST /api/v1/auth/logout successfully revokes active session');

    // Attempting to use the revoked staff token should fail with 401
    const postLogoutAccess = await api('/api/v1/auth/me', { token: staffToken });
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
