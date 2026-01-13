<script setup>
import { ref } from "vue";
import { api } from "../api";

const loadingGender = ref(false);
const loadingChurn = ref(false);
const errGender = ref("");
const errChurn = ref("");

const genderRows = ref([]); // [{GENDER, TOTAL}]
const churnOverall = ref(null); // {CHURN_PERCENT, TOTAL}
const churnByTier = ref([]); // [{PAYMENT_TIER, CHURN_PERCENT, TOTAL}]
const churnByCity = ref([]); // [{CITY, CHURN_PERCENT, TOTAL}]

const pct = (v) => {
  if (v === null || v === undefined) return "0.00";
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
};

async function loadGender() {
  errGender.value = "";
  loadingGender.value = true;
  try {
    const r = await api.get("/reports/gender");
    genderRows.value = r.data?.data ?? [];
  } catch (e) {
    errGender.value = String(e?.response?.data?.error ?? e);
  } finally {
    loadingGender.value = false;
  }
}

async function loadChurn() {
  errChurn.value = "";
  loadingChurn.value = true;
  try {
    const r = await api.get("/reports/churn");
    churnOverall.value = r.data?.overall ?? null;
    churnByTier.value = r.data?.byTier ?? [];
    churnByCity.value = r.data?.byCity ?? [];
  } catch (e) {
    errChurn.value = String(e?.response?.data?.error ?? e);
  } finally {
    loadingChurn.value = false;
  }
}
</script>

<template>
  <div class="card">
    <div class="card-header">
      <h2>📊 Reportes</h2>
      <p class="muted">Distribución demográfica y riesgo de abandono</p>
    </div>

    <!-- Botones -->
    <div class="actions">
      <button class="btn" :disabled="loadingGender" @click="loadGender">
        {{ loadingGender ? "Cargando género..." : "Cargar reporte de género" }}
      </button>

      <button class="btn primary" :disabled="loadingChurn" @click="loadChurn">
        {{ loadingChurn ? "Cargando churn..." : "Cargar reporte de churn" }}
      </button>
    </div>

    <!-- Errores -->
    <div v-if="errGender" class="alert error">
      Error género: {{ errGender }}
    </div>
    <div v-if="errChurn" class="alert error">
      Error churn: {{ errChurn }}
    </div>

    <!-- GÉNERO -->
    <div class="section" v-if="genderRows.length">
      <h3>Distribución por género</h3>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Género</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(r, i) in genderRows" :key="i">
              <td>{{ r.GENDER }}</td>
              <td>{{ r.TOTAL }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- CHURN -->
    <div class="section" v-if="churnOverall">
      <h3>Riesgo de abandono (Churn)</h3>

      <div class="kpi">
        <div class="kpi-box">
          <div class="kpi-title">Churn general</div>
          <div class="kpi-value">{{ pct(churnOverall.CHURN_PERCENT) }}%</div>
          <div class="kpi-sub">Total empleados: {{ churnOverall.TOTAL }}</div>
        </div>
      </div>

      <div class="grid">
        <!-- Por Tier -->
        <div class="panel">
          <h4>Por nivel de pago</h4>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>Tier</th>
                  <th>% Churn</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(r, i) in churnByTier" :key="i">
                  <td>{{ r.PAYMENT_TIER }}</td>
                  <td>
                    <div class="bar-row">
                      <div class="bar">
                        <div class="fill" :style="{ width: pct(r.CHURN_PERCENT) + '%' }"></div>
                      </div>
                      <span class="bar-label">{{ pct(r.CHURN_PERCENT) }}%</span>
                    </div>
                  </td>
                  <td>{{ r.TOTAL }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Por City -->
        <div class="panel">
          <h4>Por ciudad (Top)</h4>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>Ciudad</th>
                  <th>% Churn</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(r, i) in churnByCity" :key="i">
                  <td>{{ r.CITY }}</td>
                  <td>
                    <div class="bar-row">
                      <div class="bar">
                        <div class="fill" :style="{ width: pct(r.CHURN_PERCENT) + '%' }"></div>
                      </div>
                      <span class="bar-label">{{ pct(r.CHURN_PERCENT) }}%</span>
                    </div>
                  </td>
                  <td>{{ r.TOTAL }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

  </div>
</template>

<style scoped>
.card {
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 18px;
  padding: 22px;
  margin-top: 18px;
  box-shadow: 0 12px 30px rgba(0,0,0,0.25);
}
.card-header h2 { margin: 0; font-size: 22px; }
.muted { opacity: 0.75; margin-top: 6px; }

.actions {
  display: flex;
  gap: 12px;
  margin: 16px 0 10px;
  flex-wrap: wrap;
}
.btn {
  padding: 10px 14px;
  border-radius: 12px;
  border: 1px solid rgba(255,255,255,0.12);
  background: rgba(255,255,255,0.06);
  color: #fff;
  cursor: pointer;
}
.btn:hover { background: rgba(255,255,255,0.10); }
.btn:disabled { opacity: 0.6; cursor: not-allowed; }
.btn.primary {
  border-color: rgba(80,160,255,0.35);
  background: rgba(80,160,255,0.20);
}
.alert {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  font-size: 14px;
}
.alert.error {
  border: 1px solid rgba(255,80,80,0.35);
  background: rgba(255,80,80,0.12);
}

.section { margin-top: 18px; }
.table-wrap { overflow: auto; border-radius: 14px; border: 1px solid rgba(255,255,255,0.08); }
.table {
  width: 100%;
  border-collapse: collapse;
}
.table th, .table td {
  padding: 12px 12px;
  border-bottom: 1px solid rgba(255,255,255,0.06);
  text-align: left;
  white-space: nowrap;
}
.table thead th {
  background: rgba(255,255,255,0.06);
}

.kpi { margin-top: 10px; }
.kpi-box {
  border-radius: 14px;
  border: 1px solid rgba(255,255,255,0.10);
  background: rgba(255,255,255,0.05);
  padding: 14px;
}
.kpi-title { opacity: 0.8; font-size: 13px; }
.kpi-value { font-size: 28px; font-weight: 800; margin-top: 4px; }
.kpi-sub { opacity: 0.7; margin-top: 2px; font-size: 13px; }

.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin-top: 14px;
}
@media (max-width: 980px) {
  .grid { grid-template-columns: 1fr; }
}

.panel {
  border-radius: 14px;
  border: 1px solid rgba(255,255,255,0.10);
  background: rgba(255,255,255,0.04);
  padding: 12px;
}

.bar-row { display: flex; align-items: center; gap: 10px; }
.bar {
  height: 10px;
  width: 140px;
  border-radius: 999px;
  background: rgba(255,255,255,0.10);
  overflow: hidden;
}
.fill {
  height: 100%;
  background: rgba(80,160,255,0.9);
}
.bar-label { opacity: 0.9; font-size: 13px; }
</style>
