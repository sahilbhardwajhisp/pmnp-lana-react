import React from 'react';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend } from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { useDataInformationAnalytics } from '../../utils/useDataInformationAnalytics';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const displayNumber = value => value == null ? '—' : value.toLocaleString('en-US', { maximumFractionDigits: 2 });
const zero = value => value == null ? 0 : value;
const displayPercent = value => value == null ? '—' : `${displayNumber(value)}%`;

const DataInformationSystemWidgets = ({ filters = {}, offlineMode }) => {
    const analytics = useDataInformationAnalytics(filters, offlineMode);

    // DHIS2-only rendering: when figures are unavailable the whole dashboard
    // shows its empty state (no ODK fallback on this page).
    if (!analytics.values) {
        return (
            <div className="key-figures-panel">
                <h3>IT Infrastructure Checklist</h3>
                <p role="status" style={{ color: '#555', padding: '12px 0' }}>
                    {analytics.message || 'No DHIS2 figures for this selection.'}
                </p>
            </div>
        );
    }

    const v = analytics.values;
    const totalPCs = v.totalPCs ?? (zero(v.pcWithNet) + zero(v.pcWithoutNet));
    // Indicator percent when present, else widget-consistent share.
    const sharePct = (num, total) => total > 0 ? +((num / total) * 100).toFixed(2) : null;

    const systems = [
        { label: 'FHSIS', yes: v.fhsisYes, responding: v.fhsisRespondingLguCount },
        { label: 'OPT+', yes: v.optYes, responding: v.optRespondingLguCount },
        { label: 'PMNP', yes: v.pmnpYes, responding: v.pmnpRespondingLguCount },
        { label: 'MELLPI', yes: v.mellpiYes, responding: v.mellpiRespondingLguCount },
        { label: 'iClinicSys', yes: v.iclinicsysYes, responding: v.iclinicsysRespondingLguCount },
        { label: 'Others', yes: v.othersysYes, responding: v.othersysRespondingLguCount },
    ];

    const locationData = {
        labels: ['PC w/ Internet', 'PC w/o Internet', 'Printers', 'Standby Generators', 'Emergency Lights'],
        datasets: [
            {
                label: 'BHS Qty',
                data: [zero(v.pcWithNetBhs), zero(v.pcWithoutNetBhs), zero(v.printersBhs), zero(v.generatorsBhs), zero(v.emergencyLightsBhs)],
                backgroundColor: '#4e73df'
            },
            {
                label: 'MNAO Qty',
                data: [zero(v.pcWithNetMnao), zero(v.pcWithoutNetMnao), zero(v.printersMnao), zero(v.generatorsMnao), zero(v.emergencyLightsMnao)],
                backgroundColor: '#1cc88a'
            }
        ]
    };

    return (
        <>
            <div className="key-figures-panel">
                <h3>IT Infrastructure Checklist
</h3>
                <p style={{ fontSize: '0.85rem', color: '#858796', marginBottom: '1.5rem' }}>
                    Inventory Summary of Data Information Systems
                </p>
                <div className="coverage-section">
                    <div className="coverage-grid">
                        <div className="coverage-item">
                            <div className="coverage-label">PC with Internet</div>
                            <div className="coverage-value">{displayNumber(v.pcWithNet)}</div>
                            <div className="coverage-perc">{displayPercent(v.pctPcWithInternet ?? sharePct(v.pcWithNet, totalPCs))}</div>
                        </div>
                        <div className="coverage-item">
                            <div className="coverage-label">PC without Internet</div>
                            <div className="coverage-value">{displayNumber(v.pcWithoutNet)}</div>
                            <div className="coverage-perc">{displayPercent(v.pctPcWithoutInternet ?? sharePct(v.pcWithoutNet, totalPCs))}</div>
                        </div>
                        <div className="coverage-item">
                            <div className="coverage-label">Licensed Office Software</div>
                            <div className="coverage-value">{displayNumber(v.licensedSoftwareLguCount)}</div>
                            <div className="coverage-perc">{displayPercent(v.pctPcLicensedSoftware)}</div>
                        </div>
                    </div>
                    <div className="coverage-grid" style={{ marginTop: '.5rem' }}>
                        <div className="coverage-item">
                            <div className="coverage-label">Emergency Lights</div>
                            <div className="coverage-value">{displayNumber(v.emergencyLights)}</div>
                        </div>
                        <div className="coverage-item">
                            <div className="coverage-label">Standby Generators</div>
                            <div className="coverage-value">{displayNumber(v.generators)}</div>
                        </div>
                        <div className="coverage-item">
                            <div className="coverage-label">Printers</div>
                            <div className="coverage-value">{displayNumber(v.printers)}</div>
                            <div className="coverage-perc">{displayPercent(v.pctPcWithPrinters)}</div>
                        </div>
                    </div>
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem', marginTop: '1.5rem', marginBottom: '1.5rem' }}>
                <div className="chart-card">
                    <h4>Location Presence: BHS vs. MNAO</h4>
                    <div style={{ height: '300px' }}>
                        <Bar
                            data={locationData}
                            options={{
                                responsive: true,
                                maintainAspectRatio: false,
                                scales: { y: { beginAtZero: true } }
                            }}
                        />
                    </div>
                </div>

                <div className="chart-card">
                    <h4>System Implementation Summary</h4>
                    {systems.map(sys => (
                        <SummaryRow key={sys.label} label={`${sys.label} Present`} count={zero(sys.yes)} total={sys.responding} />
                    ))}
                </div>
            </div>
        </>
    );
};

const SummaryRow = ({ label, count, total }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid #e3e6f0' }}>
        <span style={{ fontSize: '0.9rem', color: '#5a5c69' }}>{label}</span>
        <span style={{ fontSize: '0.9rem', fontWeight: 'bold', color: count > 0 ? '#1cc88a' : '#e74a3b' }}>
            {count}{total != null ? ` / ${total}` : ''}
        </span>
    </div>
);

export default DataInformationSystemWidgets;
