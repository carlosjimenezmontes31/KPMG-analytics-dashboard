<template>
  <div class="wrap">
    <h1>KPMG Analytics Dashboard</h1>

    <!-- ====== AUTH ====== -->
    <section class="card" v-if="!isAuthed">
      <h2>Login</h2>
      <p class="muted">
        Usuarios de prueba: <b>rrhh / rrhh123</b> — <b>gerente / gerente123</b> — <b>analista / analista123</b>
      </p>

      <div class="row">
        <input v-model="login.username" placeholder="Usuario" />
        <input v-model="login.password" type="password" placeholder="Contraseña" />
        <button class="primary" @click="doLogin" :disabled="loadingLogin">
          {{ loadingLogin ? "Entrando..." : "Entrar" }}
        </button>
      </div>

      <p v-if="authError" class="error">Error: {{ authError }}</p>
    </section>

    <!-- ====== APP ====== -->
    <section class="card" v-else>
      <div class="topbar">
        <div>
          <h2 class="welcome">Bienvenido, {{ user.username }} ({{ user.role }})</h2>
          <p class="muted">Token activo. Los endpoints ya van con Authorization automáticamente.</p>
        </div>
        <button class="ghost" @click="logout">Cerrar sesión</button>
      </div>

      <div class="tabs">
        <button :class="{ active: view === 'employees' }" @click="view = 'employees'">Empleados</button>
        <button :class="{ active: view === 'reports' }" @click="view = 'reports'">Reportes</button>
      </div>

      <!-- ================= EMPLOYEES ================= -->
      <section v-if="view === 'employees'">
        <div class="filters">
          <div class="row">
            <input v-model="filters.education" placeholder="Educación (ej. Masters)" />
            <input v-model="filters.city" placeholder="Ciudad (ej. Bangalore)" />

            <select v-model="filters.gender">
              <option value="">Género (todos)</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>

            <select v-model="filters.everBenched">
              <option value="">Banquillo (todos)</option>
              <option value="Yes">Yes</option>
              <option value="No">No</option>
            </select>

            <input v-model="filters.paymentTier" placeholder="Nivel de pago (1/2/3)" />
            <input v-model="filters.leaveOrNot" placeholder="Salir (0/1)" />
          </div>

          <div class="row">
            <input v-model="filters.minAge" placeholder="Edad mín" />
            <input v-model="filters.maxAge" placeholder="Edad máx" />
            <input v-model="filters.minExp" placeholder="Exp mín (años)" />
            <input v-model="filters.maxExp" placeholder="Exp máx (años)" />
          </div>

          <div class="row">
            <input v-model="filters.minJoiningYear" placeholder="Año ingreso mín" />
            <input v-model="filters.maxJoiningYear" placeholder="Año ingreso máx" />

            <span class="spacer"></span>

            <button @click="loadEmployees" :disabled="loadingEmployees">
              {{ loadingEmployees ? "Cargando..." : "Actualizar lista" }}
            </button>
            <button class="ghost" @click="clearFilters" :disabled="loadingEmployees">Limpiar</button>

            <!-- ✅ EXPORT CSV (opción 1) -->
            <button class="primary" @click="exportEmployeesCSV" :disabled="loadingEmployees">
              Exportar CSV
            </button>

            <label class="size">
              Tamaño:
              <select v-model.number="size" @change="goFirst">
                <option :value="5">5</option>
                <option :value="10">10</option>
                <option :value="20">20</option>
                <option :value="50">50</option>
              </select>
            </label>
          </div>

          <p class="muted">✨ Filtro “manual”: escribe y presiona <b>Actualizar lista</b> para evitar spam de requests.</p>
        </div>

        <h3 class="center">Empleados ({{ total }})</h3>

        <div class="tableWrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Educación</th>
                <th>Año</th>
                <th>Ciudad</th>
                <th>Pago</th>
                <th>Edad</th>
                <th>Género</th>
                <th>Banquillo</th>
                <th>Exp</th>
                <th>Salir</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="e in employees" :key="e.EMPLOYEE_ID">
                <td>{{ e.EMPLOYEE_ID }}</td>
                <td>{{ e.EDUCATION }}</td>
                <td>{{ e.JOINING_YEAR }}</td>
                <td>{{ e.CITY }}</td>
                <td>{{ e.PAYMENT_TIER }}</td>
                <td>{{ e.AGE }}</td>
                <td>{{ e.GENDER }}</td>
                <td>{{ e.EVER_BENCHED }}</td>
                <td>{{ e.EXP_CURRENT_DOMAIN_YEARS }}</td>
                <td>{{ e.LEAVE_OR_NOT }}</td>
              </tr>

              <tr v-if="!employees.length">
                <td colspan="10" class="empty">Sin resultados</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="pager">
          <button class="ghost" @click="prevPage" :disabled="page <= 1 || loadingEmployees">Anterior</button>
          <div class="muted">Página {{ page }} / {{ totalPages }}</div>
          <button class="ghost" @click="nextPage" :disabled="page >= totalPages || loadingEmployees">Siguiente</button>
        </div>

        <p v-if="employeesError" class="error">{{ employeesError }}</p>
      </section>

      <!-- ================= REPORTES ================= -->
      <section v-if="view === 'reports'">
        <div class="row">
          <button @click="loadReports" :disabled="loadingReports">
            {{ loadingReports ? "Cargando..." : "Cargar reportes" }}
          </button>

          <!-- (Opcional) Export reportes -->
          <button class="primary" @click="exportGenderCSV" :disabled="loadingReports">CSV Género</button>
          <button class="primary" @click="exportChurnTierCSV" :disabled="loadingReports">CSV Churn Tier</button>
        </div>

        <div class="reportGrid">
          <div class="reportCard">
            <h3>Distribución por género</h3>
            <canvas ref="genderChart"></canvas>

            <table>
              <thead>
                <tr><th>Género</th><th>Total</th></tr>
              </thead>
              <tbody>
                <tr v-for="g in genderReport" :key="g.GENDER">
                  <td>{{ g.GENDER }}</td>
                  <td>{{ g.TOTAL }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="reportCard">
            <h3>Churn por Payment Tier</h3>
            <canvas ref="churnTierChart"></canvas>

            <table>
              <thead>
                <tr><th>Tier</th><th>% Churn</th><th>Total</th></tr>
              </thead>
              <tbody>
                <tr v-for="c in churnByTier" :key="c.PAYMENT_TIER">
                  <td>{{ c.PAYMENT_TIER }}</td>
                  <td>{{ c.CHURN_PERCENT }}%</td>
                  <td>{{ c.TOTAL }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <p v-if="reportsError" class="error">{{ reportsError }}</p>
      </section>
    </section>
  </div>
</template>

<script>
import { api } from "./api";
import Chart from "chart.js/auto";

export default {
  data() {
    return {
      // auth
      login: { username: "", password: "" },
      user: { username: "", role: "" },
      isAuthed: false,
      authError: "",
      loadingLogin: false,

      // view
      view: "employees",

      // employees
      filters: {
        education: "",
        city: "",
        gender: "",
        everBenched: "",
        paymentTier: "",
        leaveOrNot: "",
        minAge: "",
        maxAge: "",
        minExp: "",
        maxExp: "",
        minJoiningYear: "",
        maxJoiningYear: "",
      },
      employees: [],
      page: 1,
      size: 10,
      total: 0,
      totalPages: 1,
      loadingEmployees: false,
      employeesError: "",

      // reports
      genderReport: [],
      churnByTier: [],
      chartGender: null,
      chartChurnTier: null,
      loadingReports: false,
      reportsError: "",
    };
  },

  methods: {
    // ---------- AUTH ----------
    async doLogin() {
      this.authError = "";
      this.loadingLogin = true;
      try {
        const r = await api.post("/auth/login", {
          username: this.login.username,
          password: this.login.password,
        });

        localStorage.setItem("token", r.data.token);
        this.user.username = r.data.username;
        this.user.role = r.data.role;
        this.isAuthed = true;

        this.view = "employees";
        await this.loadEmployees();
      } catch (e) {
        this.authError = e?.response?.data?.error || String(e);
      } finally {
        this.loadingLogin = false;
      }
    },

    logout() {
      localStorage.removeItem("token");
      this.isAuthed = false;
      this.user = { username: "", role: "" };
      this.login = { username: "", password: "" };
      this.view = "employees";
      this.employees = [];
      this.total = 0;
      this.destroyCharts();
    },

    // ---------- EMPLOYEES ----------
    buildEmployeesParams() {
      const p = {
        page: this.page,
        size: this.size,
      };

      // Solo enviar params si traen algo (evita ruido)
      Object.entries(this.filters).forEach(([k, v]) => {
        if (v !== null && v !== undefined && String(v).trim() !== "") {
          p[k] = v;
        }
      });

      return p;
    },

    async loadEmployees() {
      this.employeesError = "";
      this.loadingEmployees = true;
      try {
        const r = await api.get("/employees", { params: this.buildEmployeesParams() });

        this.employees = r.data.data || [];
        this.total = r.data.total || 0;
        this.totalPages = r.data.totalPages || 1;
      } catch (e) {
        this.employeesError = e?.response?.data?.error || String(e);
        this.employees = [];
        this.total = 0;
        this.totalPages = 1;
      } finally {
        this.loadingEmployees = false;
      }
    },

    goFirst() {
      this.page = 1;
      this.loadEmployees();
    },

    prevPage() {
      if (this.page > 1) {
        this.page--;
        this.loadEmployees();
      }
    },

    nextPage() {
      if (this.page < this.totalPages) {
        this.page++;
        this.loadEmployees();
      }
    },

    clearFilters() {
      this.filters = {
        education: "",
        city: "",
        gender: "",
        everBenched: "",
        paymentTier: "",
        leaveOrNot: "",
        minAge: "",
        maxAge: "",
        minExp: "",
        maxExp: "",
        minJoiningYear: "",
        maxJoiningYear: "",
      };
      this.page = 1;
      this.loadEmployees();
    },

    // ✅ EXPORT CSV (opción 1)
    async exportEmployeesCSV() {
      try {
        const params = { ...this.buildEmployeesParams() };
        delete params.page;
        delete params.size;

        const r = await api.get("/employees/export/csv", {
          params,
          responseType: "blob",
        });

        const blob = new Blob([r.data], { type: "text/csv;charset=utf-8" });
        const url = window.URL.createObjectURL(blob);

        const a = document.createElement("a");
        a.href = url;
        a.download = `employees_export_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();

        window.URL.revokeObjectURL(url);
      } catch (e) {
        alert("Error exportando CSV");
        console.error(e);
      }
    },

    // ---------- REPORTS ----------
    destroyCharts() {
      if (this.chartGender) this.chartGender.destroy();
      if (this.chartChurnTier) this.chartChurnTier.destroy();
      this.chartGender = null;
      this.chartChurnTier = null;
    },

    renderCharts() {
      // Gender
      const gctx = this.$refs.genderChart;
      this.chartGender = new Chart(gctx, {
        type: "bar",
        data: {
          labels: this.genderReport.map((g) => g.GENDER),
          datasets: [
            {
              label: "Empleados",
              data: this.genderReport.map((g) => g.TOTAL),
            },
          ],
        },
        options: { responsive: true, maintainAspectRatio: false },
      });

      // Churn Tier
      const cctx = this.$refs.churnTierChart;
      this.chartChurnTier = new Chart(cctx, {
        type: "bar",
        data: {
          labels: this.churnByTier.map((c) => `Tier ${c.PAYMENT_TIER}`),
          datasets: [
            {
              label: "% Churn",
              data: this.churnByTier.map((c) => c.CHURN_PERCENT),
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { beginAtZero: true } },
        },
      });
    },

    async loadReports() {
      this.reportsError = "";
      this.loadingReports = true;
      try {
        const [gender, churn] = await Promise.all([
          api.get("/reports/gender"),
          api.get("/reports/churn"),
        ]);

        this.genderReport = gender.data.data || [];
        this.churnByTier = churn.data.byTier || [];

        this.destroyCharts();
        this.$nextTick(() => this.renderCharts());
      } catch (e) {
        this.reportsError = e?.response?.data?.error || String(e);
      } finally {
        this.loadingReports = false;
      }
    },

    async exportGenderCSV() {
      try {
        const r = await api.get("/reports/gender/export/csv", { responseType: "blob" });
        const blob = new Blob([r.data], { type: "text/csv;charset=utf-8" });
        const url = window.URL.createObjectURL(blob);

        const a = document.createElement("a");
        a.href = url;
        a.download = `report_gender_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
      } catch (e) {
        alert("Error exportando CSV de género");
        console.error(e);
      }
    },

    async exportChurnTierCSV() {
      try {
        const r = await api.get("/reports/churn/by-tier/export/csv", { responseType: "blob" });
        const blob = new Blob([r.data], { type: "text/csv;charset=utf-8" });
        const url = window.URL.createObjectURL(blob);

        const a = document.createElement("a");
        a.href = url;
        a.download = `report_churn_tier_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
      } catch (e) {
        alert("Error exportando CSV de churn tier");
        console.error(e);
      }
    },
  },

  async mounted() {
    // Si ya hay token guardado, intenta levantar sesión
    const token = localStorage.getItem("token");
    if (token) {
      try {
        const me = await api.get("/auth/me");
        this.user = {
          username: me.data.user.username,
          role: me.data.user.role,
        };
        this.isAuthed = true;
        this.view = "employees";
        await this.loadEmployees();
      } catch {
        localStorage.removeItem("token");
      }
    }
  },
};
</script>

<style scoped>
.wrap {
  min-height: 100vh;
  background: radial-gradient(ellipse at top, #1d1f22 0%, #0f1012 65%);
  color: #f2f2f2;
  padding: 40px 18px;
  font-family: system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif;
}
h1 {
  font-size: 56px;
  letter-spacing: -1px;
  text-align: center;
  margin: 0 0 28px;
}
.card {
  max-width: 1100px;
  margin: 0 auto;
  background: rgba(28, 30, 34, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 18px;
  padding: 18px;
  box-shadow: 0 20px 60px rgba(0,0,0,0.35);
}
.topbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.welcome { margin: 0; }
.muted {
  color: rgba(255, 255, 255, 0.72);
  margin: 8px 0 0;
}
.tabs {
  display: flex;
  gap: 10px;
  margin: 16px 0 12px;
}
.tabs button {
  border: 1px solid rgba(255,255,255,0.12);
  background: rgba(255,255,255,0.06);
  color: #fff;
  padding: 10px 14px;
  border-radius: 12px;
  cursor: pointer;
}
.tabs button.active {
  background: rgba(255,255,255,0.14);
  border-color: rgba(255,255,255,0.22);
}
.filters {
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 14px;
  padding: 12px;
  margin-top: 10px;
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  margin: 8px 0;
}
input, select {
  background: rgba(0,0,0,0.32);
  border: 1px solid rgba(255,255,255,0.10);
  border-radius: 12px;
  color: #fff;
  padding: 10px 12px;
  min-width: 200px;
  outline: none;
}
button {
  background: rgba(255,255,255,0.10);
  border: 1px solid rgba(255,255,255,0.12);
  color: #fff;
  padding: 10px 14px;
  border-radius: 12px;
  cursor: pointer;
}
button.primary {
  background: rgba(35, 132, 255, 0.75);
  border-color: rgba(35, 132, 255, 0.9);
}
button.ghost {
  background: rgba(255,255,255,0.06);
}
button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.spacer { flex: 1; }
.size select { min-width: 90px; }
.center { text-align: center; margin: 18px 0 10px; }

.tableWrap {
  overflow: auto;
  border-radius: 14px;
  border: 1px solid rgba(255,255,255,0.08);
  background: rgba(0,0,0,0.15);
}
table {
  width: 100%;
  border-collapse: collapse;
}
th, td {
  padding: 12px 10px;
  border-bottom: 1px solid rgba(255,255,255,0.06);
  text-align: left;
  white-space: nowrap;
}
thead th {
  background: rgba(255,255,255,0.06);
}
.empty {
  text-align: center;
  color: rgba(255,255,255,0.7);
  padding: 18px 10px;
}
.pager {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 18px;
  margin-top: 12px;
}
.error {
  margin-top: 12px;
  background: rgba(255, 60, 60, 0.15);
  border: 1px solid rgba(255, 60, 60, 0.35);
  padding: 10px 12px;
  border-radius: 12px;
  color: #ffb3b3;
}

.reportGrid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-top: 12px;
}
.reportCard {
  border: 1px solid rgba(255,255,255,0.08);
  background: rgba(255,255,255,0.04);
  border-radius: 14px;
  padding: 12px;
}
.reportCard canvas {
  width: 100% !important;
  height: 240px !important;
  margin: 10px 0 12px;
}
@media (max-width: 900px) {
  h1 { font-size: 42px; }
  .reportGrid { grid-template-columns: 1fr; }
  input, select { min-width: 160px; }
}
</style>
