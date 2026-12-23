import React from 'react';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend } from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { useStakeholderAnalytics } from '../../utils/useStakeholderAnalytics';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const displayNumber = value => value == null ? '—' : value.toLocaleString('en-US', { maximumFractionDigits: 2 });

// Focus-area indicators (some are empty on the instance until LGUs report
// partners in those areas; empty ones are simply not charted).
const FOCUS_AREAS = [
    { key: 'focusBreastfeeding', label: 'Breastfeeding' },
    { key: 'focusComplementaryFeeding', label: 'Complementary Feeding' },
    { key: 'focusMaternalHealth', label: 'Maternal Health' },
    { key: 'focusInfantChildHealth', label: 'Infant / Child Health' },
    { key: 'focusImmunization', label: 'Immunization' },
    { key: 'focusWash', label: 'WASH' },
    { key: 'focusReproductiveHealth', label: 'Reproductive Health' },
];

const StakeholderPartnershipWidgets = ({ filters = {}, offlineMode }) => {
    const analytics = useStakeholderAnalytics(filters, offlineMode);

    // DHIS2-only rendering: when figures are unavailable the whole dashboard
    // shows its empty state (no ODK fallback on this page).
    if (!analytics.values) {
        return (
            <div className="key-figures-panel">
                <h3>Stakeholder Partnerships</h3>
                <p role="status" style={{ color: '#555', padding: '12px 0' }}>
                    {analytics.message || 'No DHIS2 figures for this selection.'}
                </p>
            </div>
        );
    }

    const v = analytics.values;

    const focusChartData = {
        labels: FOCUS_AREAS.filter(a => v[a.key] != null).map(a => a.label),
        datasets: [{
            label: 'LGUs reporting partners',
            data: FOCUS_AREAS.filter(a => v[a.key] != null).map(a => v[a.key]),
            backgroundColor: '#8e44ad',
            borderRadius: 6
        }]
    };

    const partnerChartData = {
        labels: ['Active Development Partners', 'Partners Covering IPs', 'NiE Partners'],
        datasets: [{
            label: 'Count',
            data: [v.devPartners ?? 0, v.ipPartners ?? 0, v.niemPartners ?? 0],
            backgroundColor: ['#ff9800', '#2196f3', '#4caf50'],
            borderRadius: 6
        }]
    };

    const barOptions = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
    };

    return (
        <>
            <div className="key-figures-panel">
                <h3>Stakeholder Partnerships
</h3>
                <div className="partners-grid grid-auto-fit" style={{ marginTop: '1rem' }}>
                    <PartnersCard title="Active Development Partners" value={displayNumber(v.devPartners)} subtext="Partners (national)" icon="🌍" color="#2196f3" />
                    <PartnersCard title="Partners Covering IPs" value={displayNumber(v.ipPartners)} subtext="Indigenous Peoples" icon="🤝" color="#ff9800" />
                    <PartnersCard title="Cluster Coordination" value={displayNumber(v.clusterCoordination)} subtext="LGUs coordinating" icon="🔗" />
                    <PartnersCard title="Nutrition in Emergencies" value={displayNumber(v.niemPartners)} subtext="Partners present" icon="🚨" />
                </div>
            </div>

            <div className="charts-grid grid-auto-fit-lg" style={{ marginTop: '1.5rem', display: 'grid', gap: '1rem' }}>
                <div className="chart-card">
                    <h4>Partner Distribution</h4>
                    <div style={{ height: '250px' }}>
                        <Bar data={partnerChartData} options={barOptions} />
                    </div>
                </div>
                <div className="chart-card">
                    <h4>Partner Focus Areas (LGUs reporting)</h4>
                    <div style={{ height: '250px' }}>
                        {focusChartData.labels.length > 0
                            ? <Bar data={focusChartData} options={barOptions} />
                            : <p style={{ color: '#858796', fontSize: '0.85rem' }}>No focus-area figures reported for this selection.</p>}
                    </div>
                </div>
            </div>
        </>
    );
};

const PartnersCard = ({ title, value, subtext, icon, color }) => (
    <div className="partners-card" style={{ borderLeft: `4px solid ${color || '#4caf50'}`, padding: '1rem', background: '#fff', boxShadow: '0 2px 4px rgba(0,0,0,0.05)', borderRadius: '4px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '1.5rem' }}>{icon}</span>
            <h4 style={{ fontSize: '0.9rem', color: '#636e72', margin: 0 }}>{title}</h4>
        </div>
        <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#2d3436', margin: '5px 0' }}>{value}</div>
        <div style={{ fontSize: '0.8rem', color: '#636e72' }}>{subtext}</div>
    </div>
);

export default StakeholderPartnershipWidgets;
