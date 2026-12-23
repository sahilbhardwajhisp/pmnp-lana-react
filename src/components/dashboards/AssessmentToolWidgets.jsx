import React from 'react';
import { Chart as ChartJS, ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement, Title } from 'chart.js';
import { Pie, Bar } from 'react-chartjs-2';
import { Database } from 'lucide-react';
import { useEquipmentSuppliesAnalytics } from '../../utils/useEquipmentSuppliesAnalytics';

ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement, Title);

const pctFmt = (v) => (v == null ? '—' : `${Number(v).toFixed(1)}%`);

/**
 * Per-tool functionality assessment dashboard (hanging_scale, digital_scale,
 * length_board, height_board, child_muac, adult_muac) — DHIS2-only.
 *
 * Reads this page's slice from the shared Equipment & Supplies module:
 * `values.tools[config.id]` (see API/equipment-supplies.js). Keeps the
 * original ODK layout: availability/coverage cards, functional/defective/
 * total cards, functionality pie, and defect-reasons bar. Note the DHIS2
 * functional/defective figures count reporting LGUs (program indicators),
 * while Total Equipment is the equipment PDE total.
 */
const AssessmentToolWidgets = ({ config, filters = {}, offlineMode }) => {
    const analytics = useEquipmentSuppliesAnalytics(filters, offlineMode);

    // Empty state: no DHIS2 figures for this selection (no ODK fallback).
    if (!analytics.values) {
        return (
            <div style={{ padding: '3rem', textAlign: 'center', backgroundColor: '#f9fafb', border: '2px dashed #e5e7eb', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1rem', margin: '1rem 0' }}>
                <div style={{ backgroundColor: '#f3f4f6', padding: '1rem', borderRadius: '50%', color: '#9ca3af' }}>
                    <Database size={40} />
                </div>
                <div>
                    <h3 style={{ margin: 0, color: '#374151', fontSize: '1.25rem', fontWeight: '600' }}>No Data Available</h3>
                    <p style={{ margin: '0.25rem 0 0', color: '#6b7280', fontSize: '0.9rem' }}>
                        {analytics.message || `No DHIS2 figures for ${config.name}.`}
                    </p>
                </div>
            </div>
        );
    }

    const tool = analytics.values.tools?.[config.id];
    if (!tool) {
        return (
            <div className="key-figures-panel">
                <h3>{config.name}</h3>
                <p role="status" style={{ color: '#555', padding: '12px 0' }}>
                    No DHIS2 figures for this selection.
                </p>
            </div>
        );
    }

    const functional = tool.functional || 0;
    const defective = tool.defective || 0;
    const hasStatus = functional > 0 || defective > 0;
    const defectEntries = Object.entries(tool.defects || {}).filter(([, n]) => n > 0);

    const pieOptions = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { position: 'bottom' },
            tooltip: {
                callbacks: {
                    label: (context) => {
                        const value = context.raw || 0;
                        const total = context.chart.getDatasetMeta(0).total;
                        const percentage = total > 0 ? ((value / total) * 100).toFixed(1) + '%' : '0%';
                        return `${context.label}: ${value} (${percentage})`;
                    },
                },
            },
        },
    };
    const barOptions = {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: 'y',
        plugins: {
            legend: { display: false },
            tooltip: {
                callbacks: {
                    label: (context) => {
                        const value = context.raw || 0;
                        const total = context.chart.getDatasetMeta(0).total;
                        const percentage = total > 0 ? ((value / total) * 100).toFixed(1) + '%' : '0%';
                        return `${context.label}: ${value} (${percentage})`;
                    },
                },
            },
        },
    };

    const statusChartData = {
        labels: ['Functional', 'Defective'],
        datasets: [{ data: [functional, defective], backgroundColor: ['#10b981', '#ef4444'] }],
    };
    const defectChartData = {
        labels: defectEntries.map(([label]) => label),
        datasets: [{ label: 'Affected Units', data: defectEntries.map(([, n]) => n), backgroundColor: '#f87171', borderRadius: 4 }],
    };

    return (
        <div className="animate-fade-in">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
                <div style={{ background: '#f0f9ff', padding: '1rem', borderRadius: '10px', border: '1px solid #bae6fd' }}>
                    <small style={{ color: '#0369a1', fontWeight: 'bold' }}>AVAILABILITY RATE</small>
                    <div style={{ fontSize: '1.8rem', fontWeight: 'bold', color: '#0c4a6e' }}>{pctFmt(tool.pctFunctional)}</div>
                </div>
                <div style={{ background: '#fff7ed', padding: '1rem', borderRadius: '10px', border: '1px solid #fed7aa' }}>
                    <small style={{ color: '#9a3412', fontWeight: 'bold' }}>COVERAGE STATUS</small>
                    <div style={{ fontSize: '1.8rem', fontWeight: 'bold', color: '#7c2d12' }}>{pctFmt(tool.coverage)}</div>
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
                <div style={{ background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', padding: '1rem', color: '#fff', borderRadius: '10px' }}>
                    <h4 style={{ fontSize: '0.8rem', margin: 0 }}>Functional Equipment</h4>
                    <div style={{ fontSize: '1.8rem', fontWeight: 'bold' }}>
                        {functional}
                        {tool.pctFunctional != null && <span style={{ fontSize: '1rem', opacity: 0.8 }}>({pctFmt(tool.pctFunctional)})</span>}
                    </div>
                </div>
                <div style={{ background: 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)', padding: '1rem', color: '#fff', borderRadius: '10px' }}>
                    <h4 style={{ fontSize: '0.8rem', margin: 0 }}>Defective Equipment</h4>
                    <div style={{ fontSize: '1.8rem', fontWeight: 'bold' }}>
                        {defective}
                        {tool.pctDefective != null && <span style={{ fontSize: '1rem', opacity: 0.8 }}>({pctFmt(tool.pctDefective)})</span>}
                    </div>
                </div>
                <div style={{ background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', padding: '1rem', color: '#fff', borderRadius: '10px' }}>
                    <h4 style={{ fontSize: '0.8rem', margin: 0 }}>Total Equipment</h4>
                    <div style={{ fontSize: '1.8rem', fontWeight: 'bold' }}>{tool.total}</div>
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem' }}>
                <div style={{ background: '#fff', padding: '1rem', borderRadius: '8px', height: '300px', boxShadow: '0 2px 4px rgba(0,0,0,0.05)' }}>
                    {hasStatus ? (
                        <Pie data={statusChartData} options={{ ...pieOptions, plugins: { ...pieOptions.plugins, title: { display: true, text: 'Functionality Distribution' } } }} />
                    ) : (
                        <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: '0.9rem' }}>No functionality data recorded</div>
                    )}
                </div>
                <div style={{ background: '#fff', padding: '1rem', borderRadius: '8px', height: '300px', boxShadow: '0 2px 4px rgba(0,0,0,0.05)' }}>
                    {defectEntries.length > 0 ? (
                        <Bar data={defectChartData} options={{ ...barOptions, plugins: { ...barOptions.plugins, title: { display: true, text: 'Reasons for Defect' } } }} />
                    ) : (
                        <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: '0.9rem' }}>No defect notes recorded</div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default AssessmentToolWidgets;
