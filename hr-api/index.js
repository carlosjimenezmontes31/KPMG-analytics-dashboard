// hr-api/index.js
const express = require("express");
const cors = require("cors");
require("dotenv").config();
const oracledb = require("oracledb");

const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

const app = express();
app.use(cors());
app.use(express.json());

// =========================
// Helpers
// =========================
const norm = (v) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (!s) return null;
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
};

const num = (v) => {
  if (v === undefined || v === null || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

async function getConn() {
  return await oracledb.getConnection({
    user: process.env.ORACLE_USER,
    password: process.env.ORACLE_PASSWORD,
    connectString: process.env.ORACLE_CONNECT_STRING,
  });
}

function signToken(user) {
  const payload = {
    sub: user.USER_ID,
    username: user.USERNAME,
    role: user.ROLE,
  };
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "8h" });
}

// CSV helpers
function csvEscape(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
function toCSV(rows, columns) {
  const header = columns.map((c) => csvEscape(c)).join(",");
  const body = rows
    .map((r) => columns.map((c) => csvEscape(r[c])).join(","))
    .join("\n");
  return `${header}\n${body}\n`;
}

// =========================
// Auth middlewares
// =========================
function authRequired(req, res, next) {
  const auth = req.headers.authorization || "";
  const [type, token] = auth.split(" ");

  if (type !== "Bearer" || !token) {
    return res.status(401).json({ ok: false, error: "Missing Bearer token" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // { sub, username, role, iat, exp }
    next();
  } catch (e) {
    return res.status(401).json({ ok: false, error: "Invalid/expired token" });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    const role = req.user?.role;
    if (!role) return res.status(401).json({ ok: false, error: "Unauthorized" });
    if (!roles.includes(role)) {
      return res.status(403).json({ ok: false, error: `Forbidden for role ${role}` });
    }
    next();
  };
}

// =========================
// AUTH ENDPOINTS
// =========================

// Login: retorna token + role
app.post("/auth/login", async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ ok: false, error: "username and password required" });
  }

  let conn;
  try {
    conn = await getConn();

    const r = await conn.execute(
      `
      SELECT USER_ID, USERNAME, PASSWORD_HASH, ROLE
      FROM USERS_APP
      WHERE USERNAME = :username
      `,
      { username },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    const user = r.rows?.[0];
    if (!user) return res.status(401).json({ ok: false, error: "Invalid credentials" });

    const ok = await bcrypt.compare(password, user.PASSWORD_HASH);
    if (!ok) return res.status(401).json({ ok: false, error: "Invalid credentials" });

    const token = signToken(user);
    return res.json({
      ok: true,
      token,
      role: user.ROLE,
      username: user.USERNAME,
    });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e) });
  } finally {
    if (conn) await conn.close();
  }
});

// Perfil actual (debug)
app.get("/auth/me", authRequired, (req, res) => {
  res.json({ ok: true, user: req.user });
});

// =========================
// Health check (público)
// =========================
app.get("/health", async (req, res) => {
  let conn;
  try {
    conn = await getConn();
    const r = await conn.execute(
      `SELECT COUNT(*) AS TOTAL FROM EMPLOYEES`,
      {},
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json({ ok: true, empleados: r.rows?.[0]?.TOTAL ?? 0 });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e) });
  } finally {
    if (conn) await conn.close();
  }
});

// =========================
// Employees: filtros + paginación
// PROTEGIDO: HR / MANAGER / ANALYST
// =========================
app.get(
  "/employees",
  authRequired,
  requireRole("HR", "MANAGER", "ANALYST"),
  async (req, res) => {
    const page = Math.max(parseInt(req.query.page ?? "1", 10), 1);
    const size = Math.min(Math.max(parseInt(req.query.size ?? "20", 10), 1), 200);
    const offset = (page - 1) * size;

    const binds = {
      education: norm(req.query.education),
      city: norm(req.query.city),
      gender: req.query.gender || null,
      everBenched: req.query.everBenched || null,
      paymentTier: num(req.query.paymentTier),
      leaveOrNot: num(req.query.leaveOrNot),
      minAge: num(req.query.minAge),
      maxAge: num(req.query.maxAge),
      minExp: num(req.query.minExp),
      maxExp: num(req.query.maxExp),
      minJoiningYear: num(req.query.minJoiningYear),
      maxJoiningYear: num(req.query.maxJoiningYear),
      offset,
      limit: size,
    };

    const where = `
      WHERE 1=1
        AND (:education IS NULL OR LOWER(TRANSLATE(EDUCATION,'ÁÉÍÓÚáéíóú','AEIOUaeiou')) LIKE '%' || :education || '%')
        AND (:city IS NULL OR LOWER(TRANSLATE(CITY,'ÁÉÍÓÚáéíóú','AEIOUaeiou')) LIKE '%' || :city || '%')
        AND (:gender IS NULL OR GENDER = :gender)
        AND (:everBenched IS NULL OR EVER_BENCHED = :everBenched)
        AND (:paymentTier IS NULL OR PAYMENT_TIER = :paymentTier)
        AND (:leaveOrNot IS NULL OR LEAVE_OR_NOT = :leaveOrNot)
        AND (:minAge IS NULL OR AGE >= :minAge)
        AND (:maxAge IS NULL OR AGE <= :maxAge)
        AND (:minExp IS NULL OR EXP_CURRENT_DOMAIN_YEARS >= :minExp)
        AND (:maxExp IS NULL OR EXP_CURRENT_DOMAIN_YEARS <= :maxExp)
        AND (:minJoiningYear IS NULL OR JOINING_YEAR >= :minJoiningYear)
        AND (:maxJoiningYear IS NULL OR JOINING_YEAR <= :maxJoiningYear)
    `;

    const sqlCount = `SELECT COUNT(*) AS TOTAL FROM EMPLOYEES ${where}`;

    const sqlData = `
      SELECT
        EMPLOYEE_ID,
        EDUCATION,
        JOINING_YEAR,
        CITY,
        PAYMENT_TIER,
        AGE,
        GENDER,
        EVER_BENCHED,
        EXP_CURRENT_DOMAIN_YEARS,
        LEAVE_OR_NOT
      FROM EMPLOYEES
      ${where}
      ORDER BY EMPLOYEE_ID
      OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    `;

    let conn;
    try {
      conn = await getConn();

      const bindsCount = { ...binds };
      delete bindsCount.offset;
      delete bindsCount.limit;

      const [countR, dataR] = await Promise.all([
        conn.execute(sqlCount, bindsCount, { outFormat: oracledb.OUT_FORMAT_OBJECT }),
        conn.execute(sqlData, binds, { outFormat: oracledb.OUT_FORMAT_OBJECT }),
      ]);

      const total = countR.rows?.[0]?.TOTAL ?? 0;

      res.json({
        page,
        size,
        total,
        totalPages: Math.ceil(total / size),
        data: dataR.rows ?? [],
      });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    } finally {
      if (conn) await conn.close();
    }
  }
);

// =========================
// EXPORT CSV (opción 1)
// PROTEGIDO: HR / MANAGER / ANALYST
// =========================
app.get(
  "/employees/export/csv",
  authRequired,
  requireRole("HR", "MANAGER", "ANALYST"),
  async (req, res) => {
    const binds = {
      education: norm(req.query.education),
      city: norm(req.query.city),
      gender: req.query.gender || null,
      everBenched: req.query.everBenched || null,
      paymentTier: num(req.query.paymentTier),
      leaveOrNot: num(req.query.leaveOrNot),
      minAge: num(req.query.minAge),
      maxAge: num(req.query.maxAge),
      minExp: num(req.query.minExp),
      maxExp: num(req.query.maxExp),
      minJoiningYear: num(req.query.minJoiningYear),
      maxJoiningYear: num(req.query.maxJoiningYear),
    };

    const where = `
      WHERE 1=1
        AND (:education IS NULL OR LOWER(TRANSLATE(EDUCATION,'ÁÉÍÓÚáéíóú','AEIOUaeiou')) LIKE '%' || :education || '%')
        AND (:city IS NULL OR LOWER(TRANSLATE(CITY,'ÁÉÍÓÚáéíóú','AEIOUaeiou')) LIKE '%' || :city || '%')
        AND (:gender IS NULL OR GENDER = :gender)
        AND (:everBenched IS NULL OR EVER_BENCHED = :everBenched)
        AND (:paymentTier IS NULL OR PAYMENT_TIER = :paymentTier)
        AND (:leaveOrNot IS NULL OR LEAVE_OR_NOT = :leaveOrNot)
        AND (:minAge IS NULL OR AGE >= :minAge)
        AND (:maxAge IS NULL OR AGE <= :maxAge)
        AND (:minExp IS NULL OR EXP_CURRENT_DOMAIN_YEARS >= :minExp)
        AND (:maxExp IS NULL OR EXP_CURRENT_DOMAIN_YEARS <= :maxExp)
        AND (:minJoiningYear IS NULL OR JOINING_YEAR >= :minJoiningYear)
        AND (:maxJoiningYear IS NULL OR JOINING_YEAR <= :maxJoiningYear)
    `;

    const sql = `
      SELECT
        EMPLOYEE_ID,
        EDUCATION,
        JOINING_YEAR,
        CITY,
        PAYMENT_TIER,
        AGE,
        GENDER,
        EVER_BENCHED,
        EXP_CURRENT_DOMAIN_YEARS,
        LEAVE_OR_NOT
      FROM EMPLOYEES
      ${where}
      ORDER BY EMPLOYEE_ID
    `;

    let conn;
    try {
      conn = await getConn();
      const r = await conn.execute(sql, binds, { outFormat: oracledb.OUT_FORMAT_OBJECT });

      const columns = [
        "EMPLOYEE_ID",
        "EDUCATION",
        "JOINING_YEAR",
        "CITY",
        "PAYMENT_TIER",
        "AGE",
        "GENDER",
        "EVER_BENCHED",
        "EXP_CURRENT_DOMAIN_YEARS",
        "LEAVE_OR_NOT",
      ];

      const csv = toCSV(r.rows ?? [], columns);

      const filename = `employees_export_${new Date().toISOString().slice(0, 10)}.csv`;
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.status(200).send(csv);
    } catch (e) {
      res.status(500).json({ ok: false, error: String(e) });
    } finally {
      if (conn) await conn.close();
    }
  }
);

// =========================
// CRUD Employees
// PROTEGIDO: SOLO HR
// =========================
app.post("/employees", authRequired, requireRole("HR"), async (req, res) => {
  const {
    education,
    joining_year,
    city,
    payment_tier,
    age,
    gender,
    ever_benched,
    exp_current_domain_years,
    leave_or_not,
  } = req.body;

  const sql = `
    INSERT INTO employees (
      education, joining_year, city, payment_tier, age,
      gender, ever_benched, exp_current_domain_years, leave_or_not
    ) VALUES (
      :education, :joining_year, :city, :payment_tier, :age,
      :gender, :ever_benched, :exp_current_domain_years, :leave_or_not
    )
    RETURNING employee_id INTO :id
  `;

  let conn;
  try {
    conn = await getConn();
    const result = await conn.execute(
      sql,
      {
        education,
        joining_year,
        city,
        payment_tier,
        age,
        gender,
        ever_benched,
        exp_current_domain_years,
        leave_or_not,
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      },
      { autoCommit: true }
    );

    res.status(201).json({ employee_id: result.outBinds.id[0] });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  } finally {
    if (conn) await conn.close();
  }
});

app.put("/employees/:id", authRequired, requireRole("HR"), async (req, res) => {
  const { id } = req.params;
  const {
    education,
    joining_year,
    city,
    payment_tier,
    age,
    gender,
    ever_benched,
    exp_current_domain_years,
    leave_or_not,
  } = req.body;

  const sql = `
    UPDATE employees
    SET
      education = :education,
      joining_year = :joining_year,
      city = :city,
      payment_tier = :payment_tier,
      age = :age,
      gender = :gender,
      ever_benched = :ever_benched,
      exp_current_domain_years = :exp_current_domain_years,
      leave_or_not = :leave_or_not
    WHERE employee_id = :id
  `;

  let conn;
  try {
    conn = await getConn();
    const r = await conn.execute(
      sql,
      {
        id: Number(id),
        education,
        joining_year,
        city,
        payment_tier,
        age,
        gender,
        ever_benched,
        exp_current_domain_years,
        leave_or_not,
      },
      { autoCommit: true }
    );

    res.json({ updated: r.rowsAffected ?? 0 });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  } finally {
    if (conn) await conn.close();
  }
});

app.delete("/employees/:id", authRequired, requireRole("HR"), async (req, res) => {
  const { id } = req.params;

  let conn;
  try {
    conn = await getConn();
    const r = await conn.execute(
      `DELETE FROM employees WHERE employee_id = :id`,
      { id: Number(id) },
      { autoCommit: true }
    );

    res.json({ deleted: r.rowsAffected ?? 0 });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  } finally {
    if (conn) await conn.close();
  }
});

// =========================
// REPORTES
// PROTEGIDO: HR / MANAGER / ANALYST
// =========================
app.get("/reports/gender", authRequired, requireRole("HR", "MANAGER", "ANALYST"), async (req, res) => {
  let conn;
  try {
    conn = await getConn();
    const r = await conn.execute(
      `
      SELECT GENDER, COUNT(*) AS TOTAL
      FROM EMPLOYEES
      GROUP BY GENDER
      ORDER BY TOTAL DESC
      `,
      {},
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    res.json({ ok: true, data: r.rows ?? [] });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e) });
  } finally {
    if (conn) await conn.close();
  }
});

app.get("/reports/churn", authRequired, requireRole("HR", "MANAGER", "ANALYST"), async (req, res) => {
  let conn;
  try {
    conn = await getConn();

    const overallQ = `
      SELECT
        ROUND(100 * AVG(CASE WHEN LEAVE_OR_NOT = 1 THEN 1 ELSE 0 END), 2) AS CHURN_PERCENT,
        COUNT(*) AS TOTAL
      FROM EMPLOYEES
    `;

    const byTierQ = `
      SELECT
        PAYMENT_TIER,
        ROUND(100 * AVG(CASE WHEN LEAVE_OR_NOT = 1 THEN 1 ELSE 0 END), 2) AS CHURN_PERCENT,
        COUNT(*) AS TOTAL
      FROM EMPLOYEES
      GROUP BY PAYMENT_TIER
      ORDER BY PAYMENT_TIER
    `;

    const byCityQ = `
      SELECT
        CITY,
        ROUND(100 * AVG(CASE WHEN LEAVE_OR_NOT = 1 THEN 1 ELSE 0 END), 2) AS CHURN_PERCENT,
        COUNT(*) AS TOTAL
      FROM EMPLOYEES
      GROUP BY CITY
      ORDER BY TOTAL DESC
      FETCH FIRST 10 ROWS ONLY
    `;

    const [overallR, byTierR, byCityR] = await Promise.all([
      conn.execute(overallQ, {}, { outFormat: oracledb.OUT_FORMAT_OBJECT }),
      conn.execute(byTierQ, {}, { outFormat: oracledb.OUT_FORMAT_OBJECT }),
      conn.execute(byCityQ, {}, { outFormat: oracledb.OUT_FORMAT_OBJECT }),
    ]);

    res.json({
      ok: true,
      overall: overallR.rows?.[0] ?? { CHURN_PERCENT: 0, TOTAL: 0 },
      byTier: byTierR.rows ?? [],
      byCity: byCityR.rows ?? [],
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e) });
  } finally {
    if (conn) await conn.close();
  }
});

// (Opcional) CSV de reportes (por si lo quieres rápido)
app.get("/reports/gender/export/csv", authRequired, requireRole("HR", "MANAGER", "ANALYST"), async (req, res) => {
  let conn;
  try {
    conn = await getConn();
    const r = await conn.execute(
      `
      SELECT GENDER, COUNT(*) AS TOTAL
      FROM EMPLOYEES
      GROUP BY GENDER
      ORDER BY TOTAL DESC
      `,
      {},
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const csv = toCSV(r.rows ?? [], ["GENDER", "TOTAL"]);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="report_gender_${new Date().toISOString().slice(0,10)}.csv"`);
    res.status(200).send(csv);
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e) });
  } finally {
    if (conn) await conn.close();
  }
});

app.get("/reports/churn/by-tier/export/csv", authRequired, requireRole("HR", "MANAGER", "ANALYST"), async (req, res) => {
  let conn;
  try {
    conn = await getConn();
    const r = await conn.execute(
      `
      SELECT
        PAYMENT_TIER,
        ROUND(100 * AVG(CASE WHEN LEAVE_OR_NOT = 1 THEN 1 ELSE 0 END), 2) AS CHURN_PERCENT,
        COUNT(*) AS TOTAL
      FROM EMPLOYEES
      GROUP BY PAYMENT_TIER
      ORDER BY PAYMENT_TIER
      `,
      {},
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const csv = toCSV(r.rows ?? [], ["PAYMENT_TIER", "CHURN_PERCENT", "TOTAL"]);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="report_churn_tier_${new Date().toISOString().slice(0,10)}.csv"`);
    res.status(200).send(csv);
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e) });
  } finally {
    if (conn) await conn.close();
  }
});

// Start server
app.listen(process.env.PORT || 3001, () => {
  console.log("API running on port", process.env.PORT || 3001);
});
