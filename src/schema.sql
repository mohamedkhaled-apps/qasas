PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  phone         TEXT UNIQUE NOT NULL,
  name          TEXT NOT NULL,
  email         TEXT,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'customer',
  active        INTEGER NOT NULL DEFAULT 1,
  is_demo       INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS addresses (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label       TEXT,
  governorate TEXT,
  city        TEXT,
  area        TEXT,
  street      TEXT,
  building    TEXT,
  floor       TEXT,
  notes       TEXT,
  phone       TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS service_types (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  code           TEXT UNIQUE NOT NULL,
  name_ar        TEXT NOT NULL,
  description    TEXT,
  estimate_min   INTEGER NOT NULL,
  estimate_max   INTEGER NOT NULL,
  warranty_days  INTEGER NOT NULL DEFAULT 90,
  warranty_terms TEXT,
  icon           TEXT,
  active         INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS orders (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no        TEXT UNIQUE NOT NULL,
  user_id         INTEGER NOT NULL REFERENCES users(id),
  service_type_id INTEGER NOT NULL REFERENCES service_types(id),
  watch_type      TEXT NOT NULL,
  brand           TEXT NOT NULL,
  model           TEXT,
  problem         TEXT NOT NULL,
  description     TEXT,
  pickup_method   TEXT NOT NULL,
  address_text    TEXT,
  contact_phone   TEXT,
  estimate_min    INTEGER,
  estimate_max    INTEGER,
  status          TEXT NOT NULL,
  technician_id   INTEGER REFERENCES users(id),
  admin_note      TEXT,
  is_demo         INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_photos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  path       TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status     TEXT NOT NULL,
  note       TEXT,
  actor_id   INTEGER,
  actor_role TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS technician_reports (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id      INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  technician_id INTEGER REFERENCES users(id),
  diagnosis     TEXT,
  work_done     TEXT,
  parts_used    TEXT,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quotes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id     INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  labor_fee    INTEGER NOT NULL DEFAULT 0,
  parts_sale   INTEGER NOT NULL DEFAULT 0,
  parts_cost   INTEGER NOT NULL DEFAULT 0,
  pickup_fee   INTEGER NOT NULL DEFAULT 0,
  delivery_fee INTEGER NOT NULL DEFAULT 0,
  discount     INTEGER NOT NULL DEFAULT 0,
  total        INTEGER NOT NULL DEFAULT 0,
  note         TEXT,
  status       TEXT NOT NULL DEFAULT 'pending',
  created_at   TEXT NOT NULL,
  decided_at   TEXT
);

CREATE TABLE IF NOT EXISTS warranties (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id        INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  warranty_no     TEXT UNIQUE NOT NULL,
  service_type_id INTEGER NOT NULL REFERENCES service_types(id),
  start_date      TEXT NOT NULL,
  end_date        TEXT NOT NULL,
  terms           TEXT,
  created_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT,
  kind       TEXT NOT NULL DEFAULT 'info',
  link       TEXT,
  read_at    TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS listings (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id),
  brand        TEXT NOT NULL,
  model        TEXT,
  ref_no       TEXT,
  condition    TEXT,
  asking_price INTEGER NOT NULL,
  description  TEXT,
  status       TEXT NOT NULL DEFAULT 'pending',
  admin_note   TEXT,
  created_at   TEXT NOT NULL,
  reviewed_at  TEXT
);

CREATE TABLE IF NOT EXISTS listing_photos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  path       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  brand       TEXT NOT NULL,
  model       TEXT,
  ref_no      TEXT,
  condition   TEXT,
  price       INTEGER NOT NULL,
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'available',
  is_demo     INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_photos (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_item_id INTEGER NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
  path         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS buy_requests (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id    INTEGER NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id),
  name       TEXT,
  phone      TEXT,
  note       TEXT,
  status     TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS listing_inquiries (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id  INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id     INTEGER REFERENCES users(id),
  name        TEXT,
  phone       TEXT,
  note        TEXT,
  status      TEXT NOT NULL DEFAULT 'new',
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS parts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT NOT NULL,
  sku          TEXT,
  qty          INTEGER NOT NULL DEFAULT 0,
  low_stock_at INTEGER NOT NULL DEFAULT 3,
  cost_price   INTEGER NOT NULL DEFAULT 0,
  sale_price   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL,
  category   TEXT NOT NULL,
  amount     INTEGER NOT NULL,
  note       TEXT,
  order_id   INTEGER,
  created_by INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reviews (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  rating     INTEGER NOT NULL,
  text       TEXT,
  status     TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_events_order ON order_events(order_id);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);

-- Money received against an order (deposit, installments, refunds). Every row
-- posts a matching ledger entry so the finance page and the order agree.
CREATE TABLE IF NOT EXISTS order_payments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL DEFAULT 'payment',
  method     TEXT NOT NULL DEFAULT 'cash',
  amount     INTEGER NOT NULL,
  note       TEXT,
  ledger_id  INTEGER,
  created_by INTEGER,
  created_at TEXT NOT NULL
);

-- "I forgot my password" requests. No SMS provider yet, so the shop calls the
-- customer back and sets a temporary password from the dashboard.
CREATE TABLE IF NOT EXISTS password_resets (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phone      TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pending',
  handled_by INTEGER,
  handled_at TEXT,
  created_at TEXT NOT NULL
);

-- Parts the technician consumed, deducted from stock when the report is filed.
CREATE TABLE IF NOT EXISTS report_parts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id  INTEGER NOT NULL REFERENCES technician_reports(id) ON DELETE CASCADE,
  part_id    INTEGER NOT NULL REFERENCES parts(id),
  qty        INTEGER NOT NULL,
  unit_cost  INTEGER NOT NULL DEFAULT 0,
  unit_sale  INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payments_order ON order_payments(order_id);
CREATE INDEX IF NOT EXISTS idx_resets_status ON password_resets(status);
CREATE INDEX IF NOT EXISTS idx_report_parts ON report_parts(report_id);


-- إيصال الاستلام: الاستمارة اللي بيملاها المندوب أو الاستقبال وقت استلام الساعة.
CREATE TABLE IF NOT EXISTS intake_receipts (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id        INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  token           TEXT NOT NULL UNIQUE,
  receiver_name   TEXT,
  customer_name   TEXT,
  customer_phone  TEXT,
  brand           TEXT,
  model           TEXT,
  serial_no       TEXT,
  watch_type      TEXT,
  service_name    TEXT,
  accessories     TEXT,
  condition_notes TEXT,
  problem_notes   TEXT,
  estimate_min    INTEGER,
  estimate_max    INTEGER,
  signature       TEXT,
  created_by      INTEGER,
  created_at      TEXT NOT NULL,
  updated_by      INTEGER,
  updated_at      TEXT NOT NULL
);
