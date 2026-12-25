export type Migration = {
  version: number
  sql: string
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        type TEXT NOT NULL DEFAULT 'standar'
          CHECK (type IN ('standar', 'jasa', 'digital', 'combo')),
        price INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0),
        cost INTEGER NOT NULL DEFAULT 0 CHECK (cost >= 0),
        stock INTEGER CHECK (stock IS NULL OR stock >= 0),
        barcode TEXT,
        tampil_di_kasir INTEGER NOT NULL DEFAULT 1 CHECK (tampil_di_kasir IN (0, 1)),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE UNIQUE INDEX idx_products_barcode
        ON products (barcode)
        WHERE barcode IS NOT NULL AND barcode <> '';
      CREATE INDEX idx_products_category ON products (category_id);
      CREATE INDEX idx_products_active ON products (active);

      CREATE TABLE combo_items (
        combo_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        component_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
        portion INTEGER NOT NULL DEFAULT 1 CHECK (portion > 0),
        PRIMARY KEY (combo_id, component_id),
        CHECK (combo_id <> component_id)
      );

      CREATE INDEX idx_combo_items_component ON combo_items (component_id);

      CREATE TABLE payment_methods (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        is_cash INTEGER NOT NULL DEFAULT 0 CHECK (is_cash IN (0, 1)),
        sort_order INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
      );

      CREATE TABLE transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        subtotal INTEGER NOT NULL DEFAULT 0,
        discount_type TEXT CHECK (discount_type IS NULL OR discount_type IN ('nominal', 'persen')),
        discount_value INTEGER NOT NULL DEFAULT 0,
        discount_amount INTEGER NOT NULL DEFAULT 0,
        total INTEGER NOT NULL DEFAULT 0,
        payment_method_id INTEGER REFERENCES payment_methods(id) ON DELETE SET NULL,
        payment_method_name TEXT NOT NULL,
        paid INTEGER NOT NULL DEFAULT 0,
        change INTEGER NOT NULL DEFAULT 0,
        order_label_type TEXT
          CHECK (order_label_type IS NULL OR order_label_type IN ('dinein', 'takeaway', 'custom')),
        order_label TEXT,
        status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'void')),
        voided_at TEXT
      );

      CREATE INDEX idx_transactions_created_at ON transactions (created_at);
      CREATE INDEX idx_transactions_status ON transactions (status);

      CREATE TABLE transaction_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'standar'
          CHECK (type IN ('standar', 'jasa', 'digital', 'combo')),
        price INTEGER NOT NULL DEFAULT 0,
        cost INTEGER NOT NULL DEFAULT 0,
        qty INTEGER NOT NULL CHECK (qty > 0),
        subtotal INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX idx_transaction_items_trx ON transaction_items (transaction_id);
      CREATE INDEX idx_transaction_items_product ON transaction_items (product_id);

      INSERT INTO payment_methods (name, is_cash, sort_order) VALUES ('Tunai', 1, 0);
    `,
  },
  {
    version: 2,
    sql: `
      CREATE TABLE products_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        type TEXT NOT NULL DEFAULT 'standar'
          CHECK (type IN ('standar', 'combo')),
        price INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0),
        cost INTEGER NOT NULL DEFAULT 0 CHECK (cost >= 0),
        stock INTEGER CHECK (stock IS NULL OR stock >= 0),
        barcode TEXT,
        tampil_di_kasir INTEGER NOT NULL DEFAULT 1 CHECK (tampil_di_kasir IN (0, 1)),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      INSERT INTO products_v2
        (id, name, category_id, type, price, cost, stock, barcode, tampil_di_kasir, active, created_at, updated_at)
      SELECT
        id, name, category_id,
        CASE WHEN type IN ('jasa', 'digital') THEN 'standar' ELSE type END,
        price, cost,
        CASE WHEN type IN ('jasa', 'digital') THEN NULL ELSE stock END,
        barcode, tampil_di_kasir, active, created_at, updated_at
      FROM products;

      DROP TABLE products;
      ALTER TABLE products_v2 RENAME TO products;

      CREATE UNIQUE INDEX idx_products_barcode
        ON products (barcode)
        WHERE barcode IS NOT NULL AND barcode <> '';
      CREATE INDEX idx_products_category ON products (category_id);
      CREATE INDEX idx_products_active ON products (active);

      CREATE TABLE transaction_items_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'standar'
          CHECK (type IN ('standar', 'combo')),
        price INTEGER NOT NULL DEFAULT 0,
        cost INTEGER NOT NULL DEFAULT 0,
        qty INTEGER NOT NULL CHECK (qty > 0),
        subtotal INTEGER NOT NULL DEFAULT 0
      );

      INSERT INTO transaction_items_v2
        (id, transaction_id, product_id, name, type, price, cost, qty, subtotal)
      SELECT
        id, transaction_id, product_id, name,
        CASE WHEN type IN ('jasa', 'digital') THEN 'standar' ELSE type END,
        price, cost, qty, subtotal
      FROM transaction_items;

      DROP TABLE transaction_items;
      ALTER TABLE transaction_items_v2 RENAME TO transaction_items;

      CREATE INDEX idx_transaction_items_trx ON transaction_items (transaction_id);
      CREATE INDEX idx_transaction_items_product ON transaction_items (product_id);
    `,
  },
  {
    version: 3,
    sql: `
      CREATE TABLE stock_adjustments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        product_name TEXT NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('tambah', 'kurang', 'set')),
        qty INTEGER NOT NULL CHECK (qty >= 0),
        before_stock INTEGER NOT NULL CHECK (before_stock >= 0),
        after_stock INTEGER NOT NULL CHECK (after_stock >= 0),
        note TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE INDEX idx_stock_adjustments_product ON stock_adjustments (product_id);
      CREATE INDEX idx_stock_adjustments_created_at ON stock_adjustments (created_at);
    `,
  },
  {
    version: 4,
    sql: `
      ALTER TABLE products ADD COLUMN unit TEXT NOT NULL DEFAULT 'pcs'
        CHECK (unit IN ('g', 'ml', 'pcs'));
      ALTER TABLE products ADD COLUMN package_name TEXT;
      ALTER TABLE products ADD COLUMN package_factor INTEGER
        CHECK (package_factor IS NULL OR package_factor >= 2);
      ALTER TABLE products ADD COLUMN sell_by_package INTEGER NOT NULL DEFAULT 0
        CHECK (sell_by_package IN (0, 1));

      ALTER TABLE transactions ADD COLUMN deductions_recorded INTEGER NOT NULL DEFAULT 0
        CHECK (deductions_recorded IN (0, 1));

      CREATE TABLE transaction_deductions (
        transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        qty INTEGER NOT NULL CHECK (qty > 0),
        PRIMARY KEY (transaction_id, product_id)
      );

      CREATE INDEX idx_transaction_deductions_product ON transaction_deductions (product_id);
    `,
  },
  {
    version: 5,
    sql: `
      CREATE TABLE stock_adjustments_v5 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        product_name TEXT NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('tambah', 'kurang', 'set')),
        qty INTEGER NOT NULL CHECK (qty >= 0),
        before_stock INTEGER NOT NULL,
        after_stock INTEGER NOT NULL CHECK (after_stock >= 0),
        note TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      INSERT INTO stock_adjustments_v5
        (id, product_id, product_name, mode, qty, before_stock, after_stock, note, created_at)
      SELECT id, product_id, product_name, mode, qty, before_stock, after_stock, note, created_at
        FROM stock_adjustments;

      DROP TABLE stock_adjustments;
      ALTER TABLE stock_adjustments_v5 RENAME TO stock_adjustments;

      CREATE INDEX idx_stock_adjustments_product ON stock_adjustments (product_id);
      CREATE INDEX idx_stock_adjustments_created_at ON stock_adjustments (created_at);
    `,
  },
  {
    version: 6,
    sql: `
      UPDATE products
         SET price = price * 100,
             cost = cost * 100;

      UPDATE transactions
         SET subtotal = subtotal * 100,
             discount_value = CASE
               WHEN discount_type = 'nominal' THEN discount_value * 100
               ELSE discount_value
             END,
             discount_amount = discount_amount * 100,
             total = total * 100,
             paid = paid * 100,
             change = change * 100;

      UPDATE transaction_items
         SET price = price * 100,
             cost = cost * 100,
             subtotal = subtotal * 100;
    `,
  },
  {
    version: 7,
    sql: `
      CREATE TABLE units (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1))
      );

      INSERT INTO units (name, sort_order, is_default) VALUES
        ('pcs', 0, 1),
        ('g', 1, 0),
        ('ml', 2, 0);

      CREATE TABLE products_v7 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        type TEXT NOT NULL DEFAULT 'standar'
          CHECK (type IN ('standar', 'combo')),
        price INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0),
        cost INTEGER NOT NULL DEFAULT 0 CHECK (cost >= 0),
        stock INTEGER CHECK (stock IS NULL OR stock >= 0),
        barcode TEXT,
        tampil_di_kasir INTEGER NOT NULL DEFAULT 1 CHECK (tampil_di_kasir IN (0, 1)),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        unit TEXT NOT NULL DEFAULT 'pcs'
          REFERENCES units(name) ON UPDATE CASCADE ON DELETE RESTRICT,
        package_name TEXT,
        package_factor INTEGER CHECK (package_factor IS NULL OR package_factor >= 2),
        sell_by_package INTEGER NOT NULL DEFAULT 0 CHECK (sell_by_package IN (0, 1))
      );

      INSERT INTO products_v7
        (id, name, category_id, type, price, cost, stock, barcode, tampil_di_kasir, active,
         created_at, updated_at, unit, package_name, package_factor, sell_by_package)
      SELECT
        id, name, category_id, type, price, cost, stock, barcode, tampil_di_kasir, active,
        created_at, updated_at, unit, package_name, package_factor, sell_by_package
      FROM products;

      DROP TABLE products;
      ALTER TABLE products_v7 RENAME TO products;

      CREATE UNIQUE INDEX idx_products_barcode
        ON products (barcode)
        WHERE barcode IS NOT NULL AND barcode <> '';
      CREATE INDEX idx_products_category ON products (category_id);
      CREATE INDEX idx_products_active ON products (active);
    `,
  },
  {
    version: 8,
    sql: `
      UPDATE products
         SET category_id = (
           SELECT MIN(c2.id)
             FROM categories c1
             JOIN categories c2 ON lower(c2.name) = lower(c1.name)
            WHERE c1.id = products.category_id
         )
       WHERE category_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM categories c1 WHERE c1.id = products.category_id);

      DELETE FROM categories
       WHERE id NOT IN (SELECT MIN(id) FROM categories GROUP BY lower(name));

      CREATE UNIQUE INDEX idx_categories_name_nocase ON categories (lower(name));
    `,
  },
  {
    version: 9,
    sql: `
      CREATE TABLE held_bills (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        label_type TEXT
          CHECK (label_type IS NULL OR label_type IN ('dinein', 'takeaway')),
        label TEXT,
        discount_type TEXT
          CHECK (discount_type IS NULL OR discount_type IN ('nominal', 'persen')),
        discount_value INTEGER NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE INDEX idx_held_bills_created_at ON held_bills (created_at);

      CREATE TABLE held_bill_items (
        bill_id INTEGER NOT NULL REFERENCES held_bills(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        qty INTEGER NOT NULL CHECK (qty > 0),
        PRIMARY KEY (bill_id, product_id)
      );

      CREATE INDEX idx_held_bill_items_product ON held_bill_items (product_id);
    `,
  },
]
