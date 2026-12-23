import React from 'react';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, ArcElement } from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { useDemographicAnalytics } from '../../utils/useDemographicAnalytics';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, ArcElement);

const displayNumber = value => value == null ? '—' : value.toLocaleString('en-US', { maximumFractionDigits: 2 });
const displayPercent = value => value == null ? '—' : `${displayNumber(value)}%`;
const share = (value, total) => total > 0 && value != null ? value / total * 100 : null;
// A zero is a real reported count, not a missing value.
const zero = value => value == null ? 0 : value;

const DemographicWidgets = ({ filters = {}, offlineMode }) => {
    const analytics = useDemographicAnalytics(filters, offlineMode);

    // DHIS2-only rendering: when figures are unavailable the whole dashboard
    // shows its empty state (no ODK fallback on this page).
    if (!analytics.values) {
        return (
            <div className="key-figures-panel">
                <h3>Key Figures</h3>
                <p role="status" style={{ color: '#555', padding: '12px 0' }}>
                    {analytics.message || 'No DHIS2 figures for this selection.'}
                </p>
            </div>
        );
    }

    const v = analytics.values;
    const stats = {
        totalPop: zero(v.totalPop),
        totalHH: zero(v.totalHH),
        totalBrgys: zero(v.totalBrgys),
        avgPoverty: v.avgPoverty,
        pop059: zero(v.pop059),
        popPLW: zero(v.popPLW),
        popIP: zero(v.popIP),
        popWRA: zero(v.popWRA),
        rhuCount: zero(v.rhuCount),
        bhsCount: zero(v.bhsCount),
        phlCount: zero(v.phlCount),
        nonphlCount: zero(v.nonphlCount),
        edcCount: zero(v.edcCount),
        dccCount: zero(v.dccCount),
        brgyIsland: zero(v.brgyIsland),
        brgyMount: zero(v.brgyMount),
        brgyGida: zero(v.brgyGida),
        brgyHrisk: zero(v.brgyHrisk),
        pop06m: zero(v.pop06m),
        pop611m: zero(v.pop611m),
        pop1223m: zero(v.pop1223m),
        pop24m: zero(v.pop24m),
        pop4yr: zero(v.pop4yr),
        avgHh: v.avgHh,
        primaryTotal: zero(v.primaryTotal),
        birthingTotal: zero(v.birthingTotal),
        childhoodTotal: zero(v.childhoodTotal)
    };

    const tooltipPercentageCallback = context => {
        const { dataset, dataIndex, label, raw } = context;
        const percent = dataset.reportedPercentages ? dataset.reportedPercentages[dataIndex] :
            share(raw, dataset.data.reduce((sum, value) => sum + (value ?? 0), 0));
        return `${label}: ${displayNumber(raw)} (${displayPercent(percent)})`;
    };

    const brgyData = {
        labels: ['Regular', 'Island', 'Mountainous', 'GIDA', 'High-risk'],
        datasets: [{
            data: [zero(v.regularIndicator), stats.brgyIsland, stats.brgyMount, stats.brgyGida, stats.brgyHrisk],
            reportedPercentages: [v.regularPct, v.brgyIslandPct, v.brgyMountPct, v.brgyGidaPct, v.brgyHriskPct],
            backgroundColor: ['#4caf50', '#2196f3', '#9c27b0', '#ff9800', '#f44336']
        }]
    };

    const incomeSources = {
        Agriculture: zero(v.agriculture),
        Fishing: zero(v.fishing),
        Mining: zero(v.mining),
        Tourism: zero(v.tourism),
        Others: zero(v.otherIncome)
    };
    const incScrData = {
        labels: Object.keys(incomeSources),
        datasets: [{
            data: Object.values(incomeSources),
            backgroundColor: ['#4caf50', '#2196f3', '#795548', '#9c27b0', '#607d8b']
        }]
    };

    const incomeClasses = {
        '1st': zero(v.income1),
        '2nd': zero(v.income2),
        '3rd': zero(v.income3),
        '4th': zero(v.income4),
        '5th': zero(v.income5)
    };
    const incClassData = {
        labels: Object.keys(incomeClasses),
        datasets: [{
            data: Object.values(incomeClasses),
            backgroundColor: ['#2e7d32', '#4caf50', '#8bc34a', '#fbc02d', '#f57c00']
        }]
    };

    const popData = {
        labels: ['0-6m', '6-11m', '12-23m', '2-3y', '4y'],
        datasets: [{
            label: 'Population',
            reportedPercentages: [v.pop06mPct, v.pop611mPct, v.pop1223mPct, v.pop24mPct, v.pop4yrPct],
            data: [stats.pop06m, stats.pop611m, stats.pop1223m, stats.pop24m, stats.pop4yr],
            backgroundColor: 'rgba(76, 175, 80, 0.8)',
            borderRadius: 6
        }]
    };

    return (
        <>
            <div className="key-figures-panel">
                <h3>Key Figures</h3>
                <div className="indicators-row">
                    <div className="indicator-card">
                        <div className="indicator-name">Total Population</div>
                        <div className="indicator-value">{displayNumber(stats.totalPop)}</div>
                        <div className="indicator-sub">Recent Count</div>
                    </div>
                    <div className="indicator-card">
                        <div className="indicator-name">Households</div>
                        <div className="indicator-value">{displayNumber(stats.totalHH)}</div>
                        <div className="indicator-sub">Avg {displayNumber(stats.avgHh)} / HH</div>
                    </div>
                    <div className="indicator-card">
                        <div className="indicator-name">Total Barangays</div>
                        <div className="indicator-value">{displayNumber(stats.totalBrgys)}</div>
                        <div className="indicator-sub">
                            {displayNumber(stats.brgyGida)} GIDA · {displayPercent(v.brgyGidaPct)}
                        </div>
                    </div>
                    <div className="indicator-card">
                        <div className="indicator-name">Poverty Rate</div>
                        <div className="indicator-value" style={{ color: '#d32f2f' }}>{displayPercent(stats.avgPoverty)}</div>
                        <div className="indicator-sub">Poverty Incidence</div>
                    </div>
                </div>

                <div className="coverage-section">
                    <h4>Population Groups</h4>
                    <div className="coverage-grid">
                        <div className="coverage-item">
                            <div className="coverage-label">Children 0-59 months</div>
                            <div className="coverage-value">{displayNumber(stats.pop059)}</div>
                            <div className="coverage-perc">{displayPercent(v.children_0_59)}</div>
                        </div>
                        <div className="coverage-item">
                            <div className="coverage-label">Pregnant/Lactating</div>
                            <div className="coverage-value">{displayNumber(stats.popPLW)}</div>
                            <div className="coverage-perc">{displayPercent(v.pregnant_lactating)}</div>
                        </div>
                        <div className="coverage-item">
                            <div className="coverage-label">Indigenous People</div>
                            <div className="coverage-value">{displayNumber(stats.popIP)}</div>
                            <div className="coverage-perc">{displayPercent(v.indigenous)}</div>
                        </div>
                        <div className="coverage-item">
                            <div className="coverage-label">Women 10-49 y/o</div>
                            <div className="coverage-value">{displayNumber(stats.popWRA)}</div>
                            <div className="coverage-perc">{displayPercent(v.women_10_49)}</div>
                        </div>
                    </div>
                </div>

                <div className="coverage-section" style={{ marginTop: '1.5rem' }}>
                    <h4 style={{ borderBottom: '1px solid #eee', paddingBottom: '8px', marginBottom: '15px' }}>Health Facilities</h4>
                    <MultiSegmentProgress
                        label="Primary Health Facilities"
                        reported totalPercent={v.primaryPct}
                        segments={[
                            { label: 'Rural Health Units', value: stats.rhuCount, percent: v.rhuPct, color: '#2e7d32' },
                            { label: 'Barangay Health Stations', value: stats.bhsCount, percent: v.bhsPct, color: '#4caf50' }
                        ]}
                    />
                    <MultiSegmentProgress
                        label="Birthing Facilities"
                        reported totalPercent={v.birthingPct}
                        segments={[
                            { label: 'PhilHealth Accredited', value: stats.phlCount, percent: v.phlPct, color: '#4caf50' },
                            { label: 'Non-PhilHealth Accredited', value: stats.nonphlCount, percent: v.nonphlPct, color: '#ff9800' }
                        ]}
                    />
                    <MultiSegmentProgress
                        label="Early Childhood Care and Development"
                        reported totalPercent={v.childhoodPct}
                        segments={[
                            { label: 'Early Childhood Development', value: stats.edcCount, percent: v.edcPct, color: '#2e7d32' },
                            { label: 'Day Care', value: stats.dccCount, percent: v.dccPct, color: '#4caf50' }
                        ]}
                    />
                </div>
            </div>

            <div className="charts-section">
                <div className="charts-grid">
                    <div className="chart-card">
                        <h4>Barangay Classification</h4>
                        <div className="chart-container">
                            <Doughnut
                                data={brgyData}
                                options={{
                                    responsive: true,
                                    maintainAspectRatio: false,
                                    plugins: {
                                        legend: { position: 'right' },
                                        tooltip: { callbacks: { label: tooltipPercentageCallback } }
                                    }
                                }}
                            />
                        </div>
                    </div>

                    <div className="chart-card">
                        <h4>Population Distribution of Children 0-4 years of Age</h4>
                        <div className="chart-container">
                            <Bar
                                data={popData}
                                options={{
                                    responsive: true,
                                    maintainAspectRatio: false,
                                    plugins: {
                                        legend: { display: false },
                                        tooltip: { callbacks: { label: tooltipPercentageCallback } }
                                    },
                                    scales: { y: { beginAtZero: true } }
                                }}
                            />
                        </div>
                    </div>
                </div>
            </div>

            <div className="charts-section">
                <div className="charts-grid">
                    <div className="chart-card">
                        <h4>Income Classification</h4>
                        <div className="chart-container">
                            <Bar
                                data={incClassData}
                                options={{
                                    responsive: true,
                                    maintainAspectRatio: false,
                                    plugins: {
                                        legend: { display: false },
                                        tooltip: { callbacks: { label: tooltipPercentageCallback } }
                                    },
                                    scales: { y: { beginAtZero: true } }
                                }}
                            />
                        </div>
                    </div>

                    <div className="chart-card">
                        <h4>Income Source</h4>
                        <div className="chart-container">
                            <Doughnut
                                data={incScrData}
                                options={{
                                    responsive: true,
                                    maintainAspectRatio: false,
                                    plugins: {
                                        legend: { position: 'right' },
                                        tooltip: { callbacks: { label: tooltipPercentageCallback } }
                                    }
                                }}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
};

const MultiSegmentProgress = ({ label, segments, reported, totalPercent }) => {
    const totalValue = segments.reduce((sum, s) => sum + (s.value ?? 0), 0);

    return (
        <div className="progress-item multi" style={{ marginBottom: '1.5rem' }}>
            <div className="progress-label" style={{ marginBottom: '8px', fontWeight: '600' }}>{label}</div>

            <div className="progress-bar-container" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div className="progress-bar" style={{
                    display: 'flex', flex: 1, background: '#eee', height: '24px', borderRadius: '4px', overflow: 'hidden'
                }}>
                    {segments.map((seg, idx) => (
                        <div
                            key={idx}
                            style={{
                                width: `${reported ? seg.percent ?? 0 : share(seg.value, totalValue) ?? 0}%`,
                                backgroundColor: seg.color,
                                height: '100%',
                                transition: 'width 0.4s ease'
                            }}
                        />
                    ))}
                </div>
                <span className="progress-value" style={{ minWidth: '85px', textAlign: 'right', fontWeight: 'bold' }}>
                    {displayNumber(totalValue)} ({displayPercent(totalPercent)})
                </span>
            </div>

            <div className="progress-legend" style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
                {segments.map((seg, idx) => {
                    const segmentPerc = reported ? seg.percent : share(seg.value, totalValue);
                    return (
                        <div key={idx} style={{
                            display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.7rem',
                            background: '#f4f4f4', padding: '2px 8px', borderRadius: '12px'
                        }}>
                            <i style={{ width: '8px', height: '8px', background: seg.color, borderRadius: '50%', display: 'inline-block' }}></i>
                            <span style={{ color: '#444' }}>
                                {seg.label}: <strong>{displayNumber(seg.value)}</strong> ({displayPercent(segmentPerc)})
                            </span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default DemographicWidgets;
