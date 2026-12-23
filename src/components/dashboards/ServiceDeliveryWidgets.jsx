import React, { useState } from 'react';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend } from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { useServiceDeliveryAnalytics } from '../../utils/useServiceDeliveryAnalytics';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const zero = value => value == null ? 0 : value;
// Prefer the DHIS2 indicator when present; otherwise the widget-consistent
// share (num / den * 100), same math as the original ODK version.
const pctOf = (indicator, num, den) => indicator != null ? indicator.toFixed(2) : (den > 0 ? ((zero(num) / den) * 100).toFixed(2) : 0);

const ServiceDeliveryWidgets = ({ filters = {}, offlineMode }) => {
    const [activeTab, setActiveTab] = useState('maternal');
    const analytics = useServiceDeliveryAnalytics(filters, offlineMode);

    // DHIS2-only rendering: when figures are unavailable the whole dashboard
    // shows its empty state (no ODK fallback on this page).
    if (!analytics.values) {
        return (
            <div className="key-figures-panel">
                <h3>Service Delivery Indicators</h3>
                <p role="status" style={{ color: '#555', padding: '12px 0' }}>
                    {analytics.message || 'No DHIS2 figures for this selection.'}
                </p>
            </div>
        );
    }

    const s = analytics.values;

    const maxMaternal = Math.max(zero(s.ifaComplete), zero(s.mmsComplete), zero(s.calciumComplete), 1);
    const maxInfant = Math.max(zero(s.va611), zero(s.va1259), zero(s.mnp6_11), zero(s.mnp_12_23), 1);

    const maternalChartData = {
        labels: ['Deliveries', 'Live Births', 'LBW', 'FBD'],
        datasets: [{
            label: 'Count',
            data: [zero(s.deliveries), zero(s.liveBirths), zero(s.lbw), zero(s.fbd)],
            backgroundColor: ['#e91e63', '#9c27b0', '#673ab7', '#3f51b5'],
            borderRadius: 6
        }]
    };

    const pimamChartData = {
        labels: ['SAM Cases', 'SAM Cured', 'MAM Cases', 'MAM Cured'],
        datasets: [{
            label: 'Count',
            data: [zero(s.samCases), zero(s.samCured), zero(s.mamCases), zero(s.mamCured)],
            backgroundColor: ['#f44336', '#4caf50', '#ff9800', '#8bc34a'],
            borderRadius: 6
        }]
    };

    const options = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true } }
    };

    return (
        <>
            <div className="key-figures-panel">
                <h3>Service Delivery Indicators</h3>

                <div className="tabs" style={{ display: 'flex', borderBottom: '2px solid #eee', marginBottom: '1.5rem' }}>
                    <TabButton active={activeTab === 'maternal'} onClick={() => setActiveTab('maternal')}>Maternal Services</TabButton>
                    <TabButton active={activeTab === 'infant'} onClick={() => setActiveTab('infant')}>Infant & Child Services</TabButton>
                    <TabButton active={activeTab === 'pimam'} onClick={() => setActiveTab('pimam')}>PIMAM</TabButton>
                </div>

                {activeTab === 'maternal' && (
                    <div className="tab-content active">
                        <div className="service-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                            <ServiceCard label="Total Deliveries" value={zero(s.deliveries)} type="maternal" />
                            <ServiceCard label="Live Births" value={zero(s.liveBirths)} type="maternal" percentage={pctOf(s.pctLiveBirths, s.liveBirths, s.deliveries)} />
                            <ServiceCard label="Low Birth Weight" value={zero(s.lbw)} type="maternal" percentage={pctOf(s.pctLbw, s.lbw, s.deliveries)} />
                            <ServiceCard label="Facility-Based Delivery" value={zero(s.fbd)} type="maternal" percentage={pctOf(s.pctFbd, s.fbd, s.deliveries)} />
                        </div>

                        <div className="progress-section" style={{ marginTop: '1.5rem' }}>
                            <h4 style={{ fontSize: '1rem', marginBottom: '1rem', color: '#2d3436' }}>Maternal Supplementation</h4>
                            <ProgressItem label="IFA Complete (Pregnant Women)" value={zero(s.ifaComplete)} max={maxMaternal} type="maternal" />
                            <ProgressItem label="MMS Complete" value={zero(s.mmsComplete)} max={maxMaternal} type="maternal" />
                            <ProgressItem label="Calcium Complete" value={zero(s.calciumComplete)} max={maxMaternal} type="maternal" />
                        </div>

                        <div className="charts-section">
                        <div className="charts-grid">
                            <div className="chart-card">
                                <h4>Maternal Services Overview</h4>
                                <div className="chart-container">
                                    <Bar data={maternalChartData} options={options} />
                                </div>
                            </div>
                        </div>
                        </div>
                    </div>
                )}

                {activeTab === 'infant' && (
                    <div className="tab-content active">
                        <div className="service-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                            <ServiceCard label="Early Initiation of Breastfeeding" value={zero(s.earlyBF)} type="infant" percentage={pctOf(s.pctEarlyBf, s.earlyBF, s.pop06m)} />
                            <ServiceCard label="Exclusive Breastfeeding (6 months)" value={zero(s.exclusiveBF)} type="infant" percentage={pctOf(s.pctEbf, s.exclusiveBF, s.pop06m)} />
                            <ServiceCard label="Continued Breastfeeding (1 year)" value={zero(s.continued1yr)} type="infant" percentage={pctOf(s.pctContFeeding, s.continued1yr, s.pop6_23)} />
                        </div>

                        <div className="progress-section" style={{ marginTop: '1.5rem' }}>
                            <h4 style={{ fontSize: '1rem', marginBottom: '1rem', color: '#2d3436' }}>Micronutrient Supplementation</h4>
                            <ProgressItem label="Vitamin A (6-11 months)" value={zero(s.va611)} max={maxInfant} type="infant" />
                            <ProgressItem label="Vitamin A (12-59 months)" value={zero(s.va1259)} max={maxInfant} type="infant" />
                            <ProgressItem label="MNP (6-11 months)" value={zero(s.mnp6_11)} max={maxInfant} type="infant" />
                            <ProgressItem label="MNP (12-23 months)" value={zero(s.mnp_12_23)} max={maxInfant} type="infant" />
                        </div>
                    </div>
                )}

                {activeTab === 'pimam' && (
                    <div className="tab-content active">
                        <div className="service-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                            <ServiceCard label="SAM Admissions" value={zero(s.samCases)} desc="Severe Acute Malnutrition" type="pimam" percentage={pctOf(s.pctSamAdm, s.samAdm, s.samCases)} />
                            <ServiceCard label="SAM Cured" value={zero(s.samCured)} type="pimam" percentage={pctOf(s.pctSamCured, s.samCured, s.samAdm)} />
                            <ServiceCard label="MAM Admissions" value={zero(s.mamCases)} desc="Moderate Acute Malnutrition" type="pimam" percentage={pctOf(s.pctMamAdm, s.mamAdm, s.mamCases)} />
                            <ServiceCard label="MAM Cured" value={zero(s.mamCured)} type="pimam" percentage={pctOf(s.pctMamCured, s.mamCured, s.mamAdm)} />
                        </div>


                        <div className="charts-section">
                            <div className="charts-grid">
                                <div className="chart-card">
                                    <h4>PIMAM Performance</h4>
                                    <div className="chart-container">
                                        <Bar data={pimamChartData} options={options} />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </>
    );
};

const TabButton = ({ active, onClick, children }) => (
    <button
        onClick={onClick}
        style={{
            padding: '0.75rem 1.5rem',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            fontSize: '0.9rem',
            fontWeight: active ? '600' : '500',
            color: active ? 'var(--primary-color)' : 'var(--text-light)',
            borderBottom: active ? '3px solid var(--primary-color)' : '3px solid transparent',
            transition: 'all 0.2s',
        }}
    >
        {children}
    </button>
);

const ServiceCard = ({ label, value, desc, type, percentage }) => {
    const colors = {
        maternal: '#e91e63',
        infant: '#2196f3',
        pimam: '#ff9800',
        default: 'var(--primary-color)'
    };

    const borderColor = colors[type] || colors.default;

    return (
        <div className="service-card" style={{
            position: 'relative',
            background: '#f9f9f9',
            borderRadius: '8px',
            padding: '1rem',
            textAlign: 'center',
            border: '1px solid #eee',
            borderLeft: `4px solid ${borderColor}`,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center'
        }}>
            {percentage !== undefined && (
                <div className="coverage-perc" style={{
                    position: 'absolute',
                    top: '8px',
                    right: '8px',
                    fontSize: '0.7rem',
                    fontWeight: '600',
                    color: 'black'
                }}>
                    {Number(percentage).toFixed(2)}%
                </div>
            )}

            <div className="service-label" style={{ fontSize: '0.75rem', color: '#636e72', padding: '0 2.3rem 0 0' }}>
                {label}
            </div>

            <div className="service-value" style={{ fontSize: '1.5rem', fontWeight: '700', color: '#2d3436', padding: '0 2.3rem 0 0'  }}>
                {typeof value === 'number' ? value.toLocaleString() : value}
            </div>

            {desc && (
                <div className="service-desc" style={{ fontSize: '0.7rem', color: '#999', marginTop: '0.25rem' }}>
                    {desc}
                </div>
            )}
        </div>
    );
};

const ProgressItem = ({ label, value, max, type }) => {
    const percentage = max > 0 ? (value / max) * 100 : 0;
    let fillColor = 'linear-gradient(90deg, #8fbc8f 0%, #6b8e6b 100%)';
    if (type === 'maternal') fillColor = 'linear-gradient(90deg, #f48fb1 0%, #e91e63 100%)';
    if (type === 'infant') fillColor = 'linear-gradient(90deg, #90caf9 0%, #2196f3 100%)';

    return (
        <div className="progress-item" style={{ marginBottom: '1rem' }}>
            <div className="progress-label" style={{ fontSize: '0.8rem', marginBottom: '0.3rem', color: '#2d3436' }}>{label}</div>
            <div className="progress-bar-container" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <div className="progress-bar" style={{ flex: 1, height: '20px', background: '#e0e0e0', borderRadius: '4px', overflow: 'hidden' }}>
                    <div className="progress-fill" style={{ height: '100%', borderRadius: '4px', width: `${percentage}%`, background: fillColor, transition: 'width 0.5s ease' }}></div>
                </div>
                <span className="progress-value" style={{ fontSize: '0.85rem', fontWeight: 600, minWidth: '50px', textAlign: 'right' }}>{value.toLocaleString()}</span>
            </div>
        </div>
    );
};

export default ServiceDeliveryWidgets;
