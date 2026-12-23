import React from 'react';
import {
  Chart as ChartJS,
  RadialLinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  Legend,
  ArcElement,
  CategoryScale,
  LinearScale,
  BarElement
} from 'chart.js';
import { Radar, Doughnut, Bar } from 'react-chartjs-2';
import { useLeadershipGovernanceAnalytics } from '../../utils/useLeadershipGovernanceAnalytics';

ChartJS.register(
  RadialLinearScale, PointElement, LineElement, Filler, Tooltip, Legend,
  ArcElement, CategoryScale, LinearScale, BarElement
);

const zero = (v) => (v == null ? 0 : v);

/**
 * Leadership & Governance dashboard — DHIS2-only.
 *
 * Keeps the original ODK section layout (stat cards, BNC functionality
 * doughnut, 15-policy grid, LNAP 7-point checklist, radar, comparison bar)
 * but every figure now comes from API/leadership-governance.js. Sections
 * with no DHIS2 source keep their ODK shape but render empty (radar,
 * comparison bar) or all-not-adopted (policy grid), per the user's
 * decision. When the call is unavailable the whole dashboard shows its
 * empty state (no ODK fallback).
 */
const LeadershipGovernanceWidgets = ({ filters = {}, offlineMode }) => {
  const analytics = useLeadershipGovernanceAnalytics(filters, offlineMode);

  if (!analytics.values) {
    return (
      <div className="key-figures-panel">
        <h3>Leadership &amp; Governance</h3>
        <p role="status" style={{ color: '#555', padding: '12px 0' }}>
          {analytics.message || 'No DHIS2 figures for this selection.'}
        </p>
      </div>
    );
  }

  const s = analytics.values;

  // --- BNC functionality (DHIS2 PINDs: count LGUs reporting each status) ---
  const bncTotal = zero(s.bncCount);
  const bnc = {
    ff: zero(s.bncFull),
    sf: zero(s.bncSubstantial),
    pf: zero(s.bncPartial),
    nf: zero(s.bncNonFunctional),
  };
  const doughnutData = {
    labels: ['Fully Functional', 'Substantially', 'Partially', 'Non-Functional'],
    datasets: [{ data: [bnc.ff, bnc.sf, bnc.pf, bnc.nf], backgroundColor: ['#2e7d32', '#ffa000', '#ff6f00', '#d32f2f'] }],
  };
  const hasBnc = bncTotal > 0 || (bnc.ff + bnc.sf + bnc.pf + bnc.nf) > 0;

  // --- LNAP 7-point checklist. Each row maps to a DHIS2 proxy; a row is
  //     "complete" when that proxy > 0 (the DHIS2 governance-program PDEs /
  //     intervention PINDs that stand in for the ODK lnap_score* fields). ---
  const lnapComps = [
    { id: '1', label: 'Nutrition Situation', complete: zero(s.lgNutriSitReport) > 0 },
    { id: '2', label: 'Nutrition-Specific for F1K', complete: zero(s.interventionsSpecific) > 0 },
    { id: '3', label: 'Nutrition-Sensitive', complete: zero(s.interventionsSensitive) > 0 },
    { id: '4', label: 'Enabling / Governance', complete: zero(s.lgEnablingGovernance) > 0 },
    { id: '5', label: 'Resource Mobilization', complete: zero(s.lgFundsAllocated) > 0 },
    { id: '6', label: 'Budget Source', complete: zero(s.lgBudgetSource) > 0 || zero(s.lgBudgetAllocation) > 0 || zero(s.lgAipResolution) > 0 },
    { id: '7', label: 'Baselines & Targets', complete: (zero(s.lnApBaseline) > 0 || zero(s.lnApTargets) > 0) },
  ];
  const lnapCompleteCount = lnapComps.filter((c) => c.complete).length;

  // --- 15-policy grid. DHIS2 carries only two national aggregates
  //     (target + not-adopted), no per-policy breakdown — so the grid keeps
  //     its 15-cell ODK shape but marks every cell not-adopted. ---
  const POLICY_KEYS = ['res_a','res_b','res_c','res_d','res_e','res_f','res_g','res_h','res_i','res_j','res_k','res_l','res_m','res_n','res_o'];
  const policyGrid = POLICY_KEYS.map((key) => ({
    id: key,
    shortCode: key.replace('res_', 'RES-').toUpperCase(),
    status: '03', // not adopted (no DHIS2 per-policy source)
  }));

  // --- Radar: the ODK 12-pillar chart has no DHIS2 equivalent in this URL,
  //     so the section is kept but rendered empty (user decision). ---
  const radarData = {
    labels: ['Training', 'Meetings', 'Minutes', 'OPT/School', 'Nutri Report', 'LDP', 'AIP', 'Budget', 'Interventions', 'Monitoring', 'Quarterly', 'PIR'],
    datasets: [{
      label: 'LNC Pillar Score',
      data: new Array(12).fill(0),
      backgroundColor: 'rgba(76, 175, 80, 0.2)',
      borderColor: '#4caf50',
      pointBackgroundColor: '#4caf50',
      borderWidth: 2,
      tension: 0.1,
    }],
  };

  return (
    <div className="governance-dashboard" style={{ fontFamily: 'sans-serif', color: '#333' }}>
      <div className="key-figures-panel">
        <h3>Key Figures</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '15px', marginBottom: '20px' }}>
          <StatCard title="Barangay Nutrition Committees" value={bncTotal} sub={`Out of ${zero(s.brgyCount)} Barangays`} />
          <StatCard title="7-point Quality Criteria for MNAPs" value={`${lnapCompleteCount}/7`} sub="Quality Components" />
          <StatCard title="Fully Functional BNC" value={bnc.ff} sub={`Coverage: ${s.pctBncFull == null ? '—' : `${Number(s.pctBncFull).toFixed(1)}%`}`} />
          <StatCard title="Active PPAs" value={zero(s.interventionCount)} sub="Nutrition Interventions" />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '20px', marginBottom: '20px', marginTop: '1.5rem' }}>
        {/* Radar — kept, shown empty (no DHIS2 12-pillar source) */}
        <Section title="LNC Pillar Performance (12 Indicators)">
          <div style={{ height: '350px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ flex: 1, minHeight: 0 }}>
              <Radar data={radarData} options={{ maintainAspectRatio: false, scales: { r: { beginAtZero: true, suggestedMax: 2 } } }} />
            </div>
            <p style={{ margin: '8px 0 0', fontSize: '0.75rem', color: '#999', fontStyle: 'italic', textAlign: 'center' }}>
              No DHIS2 pillar data for this selection.
            </p>
          </div>
        </Section>

        {/* BNC functionality doughnut */}
        <Section title="Barangay Nutrition Committee Functionality">
          <div style={{ height: '250px' }}>
            {hasBnc ? (
              <Doughnut data={doughnutData} options={{ maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }} />
            ) : (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: '0.85rem' }}>No BNC functionality data recorded</div>
            )}
          </div>
          <div style={{ marginTop: '15px', fontSize: '12px', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
            <InfoLine label="Total Barangays with BNC" value={bncTotal} />
            <InfoLine label="Fully Functional" value={bnc.ff} />
            <InfoLine label="Substantially Functional" value={bnc.sf} />
            <InfoLine label="Partially Functional" value={bnc.pf} />
            <InfoLine label="Non-Functional" value={bnc.nf} />
          </div>
        </Section>

        {/* Comparison bar — kept, shown empty (no per-region split in the URL) */}
        <div style={{ gridColumn: '1 / -1' }}>
          <Section title="Performance Comparison">
            <div style={{ height: '120px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: '0.85rem' }}>
              No DHIS2 per-region comparison data for this selection.
            </div>
          </Section>
        </div>

        {/* Policy adoption status — kept ODK 15-cell shape, all not-adopted */}
        <Section title="National Policies Adoption Status (15 Policies)">
          <div style={{ marginBottom: '15px', fontSize: '12px', display: 'flex', gap: '20px' }}>
            <div><strong style={{ color: '#2e7d32' }}>✓ With Docs:</strong> 0/15</div>
            <div><strong style={{ color: '#8bc34a' }}>◐ No Docs:</strong> 0/15</div>
            <div><strong style={{ color: '#999' }}>✗ Not Adopted:</strong> 15/15</div>
            <div><strong style={{ color: '#666' }}>Target (national):</strong> {zero(s.policiesTarget)}</div>
            <div><strong style={{ color: '#666' }}>Not-adopted (national):</strong> {zero(s.policiesNotAdopted)}</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '8px' }}>
            {policyGrid.map((p) => (
              <div
                key={p.id}
                title="Not adopted (no per-policy DHIS2 source)"
                style={{
                  fontSize: '10px', padding: '10px 5px', borderRadius: '4px', textAlign: 'center', color: '#fff',
                  fontWeight: 'bold', cursor: 'help', backgroundColor: '#e0e0e0',
                }}
              >
                {p.shortCode}
              </div>
            ))}
          </div>
        </Section>

        {/* LNAP quality checklist — DHIS2 proxies */}
        <Section title="LNAP Quality Components (7-point Criteria)">
          <div style={{ marginBottom: '12px', fontSize: '12px' }}>
            <strong style={{ color: '#2e7d32' }}>Completed: {lnapCompleteCount}/7</strong>
            <span style={{ color: '#999' }}> · criteria-met indicator: {zero(s.sevenPointCompleted)}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            {lnapComps.map((c) => (
              <div
                key={c.id}
                style={{
                  fontSize: '11px', display: 'flex', alignItems: 'center', gap: '8px',
                  padding: '6px', backgroundColor: c.complete ? '#f0f7f0' : '#f9f9f9', borderRadius: '4px',
                }}
              >
                <span style={{ fontSize: '14px', color: c.complete ? '#2e7d32' : '#ccc' }}>{c.complete ? '✓' : '✗'}</span>
                <span style={{ color: c.complete ? '#2e7d32' : '#999' }}>{c.label}</span>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
};

/// Helper Components
const StatCard = ({ title, value, sub }) => (
  <div style={{ background: '#fff', padding: '15px', borderRadius: '8px', border: '1px solid #eee', boxShadow: '0 2px 4px rgba(0,0,0,0.05)' }}>
    <div style={{ fontSize: '12px', color: '#777', marginBottom: '5px' }}>{title}</div>
    <div style={{ fontSize: '18px', fontWeight: 'bold' }}>{value}</div>
    <div style={{ fontSize: '11px', color: '#999' }}>{sub}</div>
  </div>
);

const Section = ({ title, children }) => (
  <div style={{ background: '#fff', padding: '20px', borderRadius: '8px', border: '1px solid #eee' }}>
    <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', borderBottom: '1px solid #eee', paddingBottom: '10px' }}>{title}</h4>
    {children}
  </div>
);

const InfoLine = ({ label, value }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #fafafa' }}>
    <span style={{ color: '#666' }}>{label}</span>
    <span style={{ fontWeight: 'bold' }}>{value}</span>
  </div>
);

export default LeadershipGovernanceWidgets;
