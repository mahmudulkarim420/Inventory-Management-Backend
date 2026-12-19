import { Router } from 'express';
import { AuthRoutes } from '../modules/auth/auth.route.js';
import { ProductRoutes } from '../modules/product/product.route.js';
import { SupplierRoutes } from '../modules/supplier/supplier.route.js';
import { CustomerRoutes } from '../modules/customer/customer.route.js';
import { PurchaseRoutes } from '../modules/purchase/purchase.route.js';
import { InventoryRoutes } from '../modules/inventory/inventory.route.js';
import { SaleRoutes } from '../modules/sale/sale.route.js';
import { PaymentRoutes } from '../modules/payment/payment.route.js';
import { SupplierPaymentRoutes } from '../modules/supplierPayment/supplierPayment.route.js';
import { ExpenseRoutes } from '../modules/expense/expense.route.js';
import { ReportRoutes } from '../modules/report/report.route.js';

const router = Router();

const moduleRoutes = [
  {
    path: '/auth',
    route: AuthRoutes,
  },
  {
    path: '/products',
    route: ProductRoutes,
  },
  {
    path: '/suppliers',
    route: SupplierRoutes,
  },
  {
    path: '/customers',
    route: CustomerRoutes,
  },
  {
    path: '/purchases',
    route: PurchaseRoutes,
  },
  {
    path: '/inventory',
    route: InventoryRoutes,
  },
  {
    path: '/sales',
    route: SaleRoutes,
  },
  {
    path: '/payments',
    route: PaymentRoutes,
  },
  {
    path: '/supplier-payments',
    route: SupplierPaymentRoutes,
  },
  {
    path: '/expenses',
    route: ExpenseRoutes,
  },
  {
    path: '/reports',
    route: ReportRoutes,
  },
];

moduleRoutes.forEach((route) => {
  router.use(route.path, route.route);
});

export default router;
