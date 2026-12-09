-- Hồ sơ nhân sự: thông tin thuế/BHXH/ngân hàng, giấy tờ (file scan), hợp đồng lao động, người phụ thuộc.
-- Mọi bảng mới: có tenant_id + RLS giống 0002, khoá ngoại kép (employee_id, tenant_id) → employees.

-- 1) Nhân viên: thêm trường (đều cho phép trống)
ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS id_number    TEXT,
  ADD COLUMN IF NOT EXISTS tax_code     TEXT,
  ADD COLUMN IF NOT EXISTS si_number    TEXT,
  ADD COLUMN IF NOT EXISTS bank_name    TEXT,
  ADD COLUMN IF NOT EXISTS bank_account TEXT,
  ADD COLUMN IF NOT EXISTS bank_holder  TEXT;

-- 2) Giấy tờ
CREATE TABLE employee_documents (
  id            UUID PRIMARY KEY,
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('cccd','hop_dong','bang_cap','suc_khoe','so_bhxh','so_yeu_ly_lich','khac')),
  title         TEXT NOT NULL,
  number        TEXT,
  issued_at     DATE,
  expires_at    DATE,
  note          TEXT NOT NULL DEFAULT '',
  file_path     TEXT,
  mime          TEXT,
  size          INTEGER,
  original_name TEXT,
  uploaded_by   UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX employee_documents_tenant_id_employee_id_idx ON employee_documents(tenant_id, employee_id);
CREATE INDEX employee_documents_tenant_id_expires_at_idx ON employee_documents(tenant_id, expires_at);
CREATE UNIQUE INDEX employee_documents_id_tenant ON employee_documents(id, tenant_id);

-- 3) Hợp đồng lao động
CREATE TABLE contracts (
  id          UUID PRIMARY KEY,
  tenant_id   UUID NOT NULL,
  employee_id UUID NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('thu_viec','xac_dinh','khong_xac_dinh','thoi_vu')),
  number      TEXT NOT NULL DEFAULT '',
  start_date  DATE NOT NULL,
  end_date    DATE,
  note        TEXT NOT NULL DEFAULT '',
  document_id UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE INDEX contracts_tenant_id_employee_id_idx ON contracts(tenant_id, employee_id);
CREATE INDEX contracts_tenant_id_end_date_idx ON contracts(tenant_id, end_date);

-- 4) Người phụ thuộc (giảm trừ gia cảnh)
CREATE TABLE dependents (
  id          UUID PRIMARY KEY,
  tenant_id   UUID NOT NULL,
  employee_id UUID NOT NULL,
  name        TEXT NOT NULL,
  relation    TEXT NOT NULL CHECK (relation IN ('con','vo_chong','cha_me','khac')),
  dob         DATE,
  tax_code    TEXT,
  id_number   TEXT,
  from_month  TEXT NOT NULL CHECK (from_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  to_month    TEXT CHECK (to_month IS NULL OR (to_month ~ '^\d{4}-(0[1-9]|1[0-2])$' AND to_month >= from_month)),
  note        TEXT NOT NULL DEFAULT '',
  document_id UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX dependents_tenant_id_employee_id_idx ON dependents(tenant_id, employee_id);

-- Khoá ngoại: tenant + khoá kép không cho trỏ chéo công ty
ALTER TABLE employee_documents ADD CONSTRAINT employee_documents_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE contracts          ADD CONSTRAINT contracts_tenant_fk          FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE dependents         ADD CONSTRAINT dependents_tenant_fk         FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE employee_documents ADD CONSTRAINT employee_documents_emp_fk FOREIGN KEY (employee_id, tenant_id) REFERENCES employees(id, tenant_id) ON DELETE CASCADE;
ALTER TABLE contracts          ADD CONSTRAINT contracts_emp_fk          FOREIGN KEY (employee_id, tenant_id) REFERENCES employees(id, tenant_id) ON DELETE CASCADE;
ALTER TABLE dependents         ADD CONSTRAINT dependents_emp_fk         FOREIGN KEY (employee_id, tenant_id) REFERENCES employees(id, tenant_id) ON DELETE CASCADE;
-- Gắn file scan: giấy tờ phải cùng công ty; xoá giấy tờ thì bỏ liên kết
ALTER TABLE contracts  ADD CONSTRAINT contracts_doc_fk  FOREIGN KEY (document_id, tenant_id) REFERENCES employee_documents(id, tenant_id) ON DELETE SET NULL (document_id);
ALTER TABLE dependents ADD CONSTRAINT dependents_doc_fk FOREIGN KEY (document_id, tenant_id) REFERENCES employee_documents(id, tenant_id) ON DELETE SET NULL (document_id);

-- RLS giống 0002
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['employee_documents','contracts','dependents'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO chamcong_app', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;
