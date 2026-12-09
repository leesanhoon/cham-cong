-- Tính lương: hồ sơ lương (lịch sử), phụ cấp, cài đặt lương theo công ty, ngày lễ, tăng ca (duyệt), bảng lương tháng.
-- Như 0003: mọi bảng có tenant_id + RLS, khoá ngoại kép (employee_id, tenant_id) → employees. Tiền: INTEGER (đồng).

-- Vùng lương tối thiểu theo chi nhánh (NĐ 293/2025: I..IV)
ALTER TABLE branches ADD COLUMN IF NOT EXISTS region INTEGER NOT NULL DEFAULT 1 CHECK (region BETWEEN 1 AND 4);

CREATE TABLE allowance_types (
  id                UUID PRIMARY KEY,
  tenant_id         UUID NOT NULL,
  name              TEXT NOT NULL,
  taxable           BOOLEAN NOT NULL DEFAULT true,
  tax_free_cap      INTEGER CHECK (tax_free_cap IS NULL OR tax_free_cap >= 0),
  insurance         BOOLEAN NOT NULL DEFAULT false,
  prorate           BOOLEAN NOT NULL DEFAULT false,
  lost_if_late_over INTEGER CHECK (lost_if_late_over IS NULL OR lost_if_late_over >= 0),
  sort_order        INTEGER NOT NULL DEFAULT 0,
  archived          BOOLEAN NOT NULL DEFAULT false,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);
CREATE UNIQUE INDEX allowance_types_id_tenant ON allowance_types(id, tenant_id);

CREATE TABLE salary_profiles (
  id               UUID PRIMARY KEY,
  tenant_id        UUID NOT NULL,
  employee_id      UUID NOT NULL,
  effective_from   DATE NOT NULL,
  pay_type         TEXT NOT NULL CHECK (pay_type IN ('thang','gio')),
  base_salary      INTEGER NOT NULL DEFAULT 0 CHECK (base_salary >= 0),
  hourly_rate      INTEGER NOT NULL DEFAULT 0 CHECK (hourly_rate >= 0),
  insurance_salary INTEGER CHECK (insurance_salary IS NULL OR insurance_salary >= 0),
  insurance_mode   TEXT NOT NULL DEFAULT 'auto' CHECK (insurance_mode IN ('auto','yes','no')),
  note             TEXT NOT NULL DEFAULT '',
  created_by       UUID,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, effective_from)
);
CREATE INDEX salary_profiles_tenant_emp ON salary_profiles(tenant_id, employee_id);

CREATE TABLE employee_allowances (
  id                UUID PRIMARY KEY,
  tenant_id         UUID NOT NULL,
  employee_id       UUID NOT NULL,
  allowance_type_id UUID NOT NULL,
  amount            INTEGER NOT NULL CHECK (amount >= 0),
  effective_from    DATE NOT NULL,
  effective_to      DATE,
  note              TEXT NOT NULL DEFAULT '',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE INDEX employee_allowances_tenant_emp ON employee_allowances(tenant_id, employee_id);

CREATE TABLE payroll_settings (
  id             UUID PRIMARY KEY,
  tenant_id      UUID NOT NULL,
  effective_from DATE NOT NULL,
  data           JSONB NOT NULL DEFAULT '{}',
  updated_by     UUID,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, effective_from)
);

CREATE TABLE holidays (
  id        UUID PRIMARY KEY,
  tenant_id UUID NOT NULL,
  date      TEXT NOT NULL CHECK (date ~ '^\d{4}-\d{2}-\d{2}$'),
  name      TEXT NOT NULL,
  paid      BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (tenant_id, date)
);

CREATE TABLE overtime_requests (
  id                UUID PRIMARY KEY,
  tenant_id         UUID NOT NULL,
  employee_id       UUID NOT NULL,
  work_date         TEXT NOT NULL CHECK (work_date ~ '^\d{4}-\d{2}-\d{2}$'),
  minutes_requested INTEGER NOT NULL CHECK (minutes_requested >= 0),
  minutes_approved  INTEGER CHECK (minutes_approved IS NULL OR minutes_approved >= 0),
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  source            TEXT NOT NULL DEFAULT 'scan' CHECK (source IN ('scan','manual')),
  approved_by       UUID,
  approved_at       TIMESTAMPTZ,
  note              TEXT NOT NULL DEFAULT '',
  review_reason     TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, work_date)
);
CREATE INDEX overtime_requests_tenant_status ON overtime_requests(tenant_id, status);
CREATE INDEX overtime_requests_tenant_date ON overtime_requests(tenant_id, work_date);

CREATE TABLE payroll_runs (
  id          UUID PRIMARY KEY,
  tenant_id   UUID NOT NULL,
  month       TEXT NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status      TEXT NOT NULL DEFAULT 'nhap' CHECK (status IN ('nhap','chot','da_tra')),
  created_by  UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  computed_at TIMESTAMPTZ,
  locked_by   UUID,
  locked_at   TIMESTAMPTZ,
  paid_at     TIMESTAMPTZ,
  totals      JSONB NOT NULL DEFAULT '{}',
  settings    JSONB NOT NULL DEFAULT '{}',
  UNIQUE (tenant_id, month)
);
CREATE UNIQUE INDEX payroll_runs_id_tenant ON payroll_runs(id, tenant_id);

CREATE TABLE payroll_items (
  id                 UUID PRIMARY KEY,
  tenant_id          UUID NOT NULL,
  run_id             UUID NOT NULL,
  employee_id        UUID NOT NULL,
  snapshot           JSONB NOT NULL DEFAULT '{}',
  cong_chuan         DOUBLE PRECISION NOT NULL DEFAULT 0,
  cong_thuc_te       DOUBLE PRECISION NOT NULL DEFAULT 0,
  luong_theo_cong    INTEGER NOT NULL DEFAULT 0,
  phu_cap            INTEGER NOT NULL DEFAULT 0,
  tang_ca            INTEGER NOT NULL DEFAULT 0,
  thuong             INTEGER NOT NULL DEFAULT 0,
  khau_tru_khac      INTEGER NOT NULL DEFAULT 0,
  gross              INTEGER NOT NULL DEFAULT 0,
  bhxh               INTEGER NOT NULL DEFAULT 0,
  bhyt               INTEGER NOT NULL DEFAULT 0,
  bhtn               INTEGER NOT NULL DEFAULT 0,
  bh_nld             INTEGER NOT NULL DEFAULT 0,
  bh_cty             INTEGER NOT NULL DEFAULT 0,
  thu_nhap_chiu_thue INTEGER NOT NULL DEFAULT 0,
  giam_tru_ban_than  INTEGER NOT NULL DEFAULT 0,
  so_npt             INTEGER NOT NULL DEFAULT 0,
  giam_tru_npt       INTEGER NOT NULL DEFAULT 0,
  thu_nhap_tinh_thue INTEGER NOT NULL DEFAULT 0,
  thue_tncn          INTEGER NOT NULL DEFAULT 0,
  tam_ung            INTEGER NOT NULL DEFAULT 0,
  thuc_nhan          INTEGER NOT NULL DEFAULT 0,
  UNIQUE (run_id, employee_id)
);
CREATE INDEX payroll_items_tenant_run ON payroll_items(tenant_id, run_id);

CREATE TABLE payroll_adjustments (
  id          UUID PRIMARY KEY,
  tenant_id   UUID NOT NULL,
  run_id      UUID NOT NULL,
  employee_id UUID NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('thuong','khau_tru','truy_linh','tam_ung')),
  amount      INTEGER NOT NULL CHECK (amount >= 0),
  taxable     BOOLEAN NOT NULL DEFAULT true,
  note        TEXT NOT NULL DEFAULT '',
  created_by  UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payroll_adjustments_tenant_run ON payroll_adjustments(tenant_id, run_id);

-- Khoá ngoại
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['allowance_types','salary_profiles','employee_allowances','payroll_settings','holidays','overtime_requests','payroll_runs','payroll_items','payroll_adjustments'] LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE', t, t || '_tenant_fk');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['salary_profiles','employee_allowances','overtime_requests','payroll_items','payroll_adjustments'] LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (employee_id, tenant_id) REFERENCES employees(id, tenant_id) ON DELETE CASCADE', t, t || '_emp_fk');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['payroll_items','payroll_adjustments'] LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (run_id, tenant_id) REFERENCES payroll_runs(id, tenant_id) ON DELETE CASCADE', t, t || '_run_fk');
  END LOOP;
END $$;
ALTER TABLE employee_allowances ADD CONSTRAINT employee_allowances_type_fk FOREIGN KEY (allowance_type_id, tenant_id) REFERENCES allowance_types(id, tenant_id) ON DELETE CASCADE;

-- RLS giống 0002/0003
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['allowance_types','salary_profiles','employee_allowances','payroll_settings','holidays','overtime_requests','payroll_runs','payroll_items','payroll_adjustments'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO chamcong_app', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;
