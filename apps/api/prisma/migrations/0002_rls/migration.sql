-- Khoá dữ liệu theo công ty bằng Row Level Security.
-- App chạy bằng role chamcong_app (không phải chủ bảng, không BYPASSRLS):
-- mỗi request đặt app.tenant_id trong transaction; database chỉ trả/nhận dòng của đúng công ty đó.
-- Nếu quên đặt app.tenant_id → current_setting trả NULL → không thấy dòng nào.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'chamcong_app') THEN
    CREATE ROLE chamcong_app LOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO chamcong_app;

-- Bảng cấp hệ thống: app không được đụng tới (đi qua kết nối chủ hệ thống)
REVOKE ALL ON tenants, platform_users FROM chamcong_app;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['departments','branches','shifts','employees','schedules','punches','audit_logs'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO chamcong_app', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;

-- Nhật ký chỉ được thêm, không sửa/xoá
REVOKE UPDATE, DELETE ON audit_logs FROM chamcong_app;


-- Khoá ngoại để dữ liệu không trỏ chéo công ty
ALTER TABLE departments ADD CONSTRAINT departments_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE branches    ADD CONSTRAINT branches_tenant_fk    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE shifts      ADD CONSTRAINT shifts_tenant_fk      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE employees   ADD CONSTRAINT employees_tenant_fk   FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE schedules   ADD CONSTRAINT schedules_tenant_fk   FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE punches     ADD CONSTRAINT punches_tenant_fk     FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE audit_logs  ADD CONSTRAINT audit_logs_tenant_fk  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

-- Khoá ngoại kép (id, tenant_id): nhân viên công ty A không thể gắn vào phòng ban / chi nhánh của công ty B
CREATE UNIQUE INDEX departments_id_tenant ON departments(id, tenant_id);
CREATE UNIQUE INDEX branches_id_tenant ON branches(id, tenant_id);
CREATE UNIQUE INDEX shifts_id_tenant ON shifts(id, tenant_id);
CREATE UNIQUE INDEX employees_id_tenant ON employees(id, tenant_id);
ALTER TABLE employees ADD CONSTRAINT employees_dept_fk   FOREIGN KEY (department_id, tenant_id) REFERENCES departments(id, tenant_id);
ALTER TABLE employees ADD CONSTRAINT employees_branch_fk FOREIGN KEY (branch_id, tenant_id) REFERENCES branches(id, tenant_id);
ALTER TABLE departments ADD CONSTRAINT departments_parent_fk FOREIGN KEY (parent_id, tenant_id) REFERENCES departments(id, tenant_id);
ALTER TABLE schedules ADD CONSTRAINT schedules_emp_fk   FOREIGN KEY (employee_id, tenant_id) REFERENCES employees(id, tenant_id) ON DELETE CASCADE;
ALTER TABLE schedules ADD CONSTRAINT schedules_shift_fk FOREIGN KEY (shift_id, tenant_id) REFERENCES shifts(id, tenant_id);
ALTER TABLE punches   ADD CONSTRAINT punches_emp_fk     FOREIGN KEY (employee_id, tenant_id) REFERENCES employees(id, tenant_id);
ALTER TABLE punches   ADD CONSTRAINT punches_branch_fk  FOREIGN KEY (branch_id, tenant_id) REFERENCES branches(id, tenant_id);
