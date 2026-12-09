-- Nghỉ phép & giải trình chấm công. Mọi bảng: tenant_id + RLS giống 0002–0004, khoá ngoại kép (employee_id, tenant_id).

-- Lần chấm bổ sung từ giải trình đã duyệt: source = 'giai_trinh' (không ảnh). Lần chấm gốc không bao giờ bị sửa/xoá.
ALTER TABLE punches ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'app';

CREATE TABLE leave_types (
  id                    UUID PRIMARY KEY,
  tenant_id             UUID NOT NULL,
  key                   TEXT,
  name                  TEXT NOT NULL,
  cell                  TEXT NOT NULL CHECK (cell IN ('P','R','KL','Ô','TS','CT')),
  paid                  BOOLEAN NOT NULL DEFAULT true,
  uses_balance          BOOLEAN NOT NULL DEFAULT false,
  counts_as_work        BOOLEAN NOT NULL DEFAULT false,
  requires_document     BOOLEAN NOT NULL DEFAULT false,
  max_days_per_request  DOUBLE PRECISION,
  color                 TEXT NOT NULL DEFAULT '#0f766e',
  sort_order            INTEGER NOT NULL DEFAULT 0,
  note                  TEXT NOT NULL DEFAULT '',
  archived              BOOLEAN NOT NULL DEFAULT false,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, key)
);

CREATE TABLE leave_settings (
  tenant_id  UUID PRIMARY KEY,
  data       JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID
);

CREATE TABLE leave_requests (
  id             UUID PRIMARY KEY,
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL,
  leave_type_id  UUID NOT NULL,
  from_date      TEXT NOT NULL,
  to_date        TEXT NOT NULL,
  part           TEXT NOT NULL DEFAULT 'full' CHECK (part IN ('full','am','pm')),
  days           DOUBLE PRECISION NOT NULL,
  dates          JSONB NOT NULL DEFAULT '[]',          -- [{date, w}] các ngày có ca được tính
  reason         TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  file_path      TEXT,
  mime           TEXT,
  original_name  TEXT,
  created_by     UUID,
  reviewed_by    UUID,
  reviewed_at    TIMESTAMPTZ,
  review_reason  TEXT,
  cancelled_by   UUID,
  cancelled_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (to_date >= from_date)
);
CREATE INDEX leave_requests_tenant_status ON leave_requests(tenant_id, status);
CREATE INDEX leave_requests_emp_dates ON leave_requests(employee_id, from_date, to_date);

CREATE TABLE leave_adjustments (
  id          UUID PRIMARY KEY,
  tenant_id   UUID NOT NULL,
  employee_id UUID NOT NULL,
  year        INTEGER NOT NULL,
  days        DOUBLE PRECISION NOT NULL,
  reason      TEXT NOT NULL,
  created_by  UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX leave_adjustments_emp ON leave_adjustments(employee_id, year);

CREATE TABLE attendance_explanations (
  id            UUID PRIMARY KEY,
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL,
  work_date     TEXT NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('quen_vao','quen_ra','tre_som','loi_thiet_bi')),
  in_time       TEXT,
  out_time      TEXT,
  reason        TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  over_limit    BOOLEAN NOT NULL DEFAULT false,
  punch_ids     UUID[] NOT NULL DEFAULT '{}',          -- lần chấm bổ sung tạo khi duyệt (nguồn 'giai_trinh')
  created_by    UUID,
  reviewed_by   UUID,
  reviewed_at   TIMESTAMPTZ,
  review_reason TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX attendance_explanations_tenant_status ON attendance_explanations(tenant_id, status);
CREATE INDEX attendance_explanations_emp_date ON attendance_explanations(employee_id, work_date);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['leave_types','leave_settings','leave_requests','leave_adjustments','attendance_explanations'] LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE', t, t || '_tenant_fk');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['leave_requests','leave_adjustments','attendance_explanations'] LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (employee_id, tenant_id) REFERENCES employees(id, tenant_id) ON DELETE CASCADE', t, t || '_emp_fk');
  END LOOP;
END $$;
ALTER TABLE leave_requests ADD CONSTRAINT leave_requests_type_fk FOREIGN KEY (leave_type_id, tenant_id) REFERENCES leave_types(id, tenant_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['leave_types','leave_settings','leave_requests','leave_adjustments','attendance_explanations'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO chamcong_app', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;
