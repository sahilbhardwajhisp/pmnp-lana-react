import React from 'react';
import { useNutritionSensitiveAnalytics } from '../../utils/useNutritionSensitiveAnalytics';

const displayNumber = value => value == null ? '—' : Number(value).toLocaleString('en-US');
const displayPercent = value => value == null ? '—' : `${displayNumber(value)}%`;
const zero = value => value == null ? 0 : value;
// Percent from a DHIS2 indicator, else a widget-consistent share of the total.
const pctOf = (indicator, num, total) => {
    if (indicator != null) return indicator;
    return total > 0 ? +((num / total) * 100).toFixed(2) : null;
};

const NutritionSensitiveWidget = ({ filters = {}, offlineMode }) => {
    const analytics = useNutritionSensitiveAnalytics(filters, offlineMode);

    // DHIS2-only rendering: when figures are unavailable the whole dashboard
    // shows its empty state (no ODK fallback on this page).
    if (!analytics.values) {
        return (
            <div className="key-figures-panel">
                <h3>Overview of Nutrition-Sensitive Services</h3>
                <p role="status" style={{ color: '#555', padding: '12px 0' }}>
                    {analytics.message || 'No DHIS2 figures for this selection.'}
                </p>
            </div>
        );
    }

    const v = analytics.values;
    const TotalHH = zero(v.TotalHH);
    const TotalBrgys = zero(v.TotalBrgys);

    return (
        <div className="main-content">
            <div className="welcome-banner" style={{ marginBottom: '1.5rem', borderRadius: '8px' }}>
                <h2>Overview of Nutrition-Sensitive Services
</h2>
            </div>

            <div className="charts-grid" style={{ gridTemplateColumns: '1fr' }}>
                {/* SECTION 1: WASH */}
                <div className="chart-card">
                    <h4 style={{ borderBottom: '2px solid var(--success)', paddingBottom: '0.5rem' }}>Water, Sanitation, and Hygiene (WASH) &amp; Environmental Health</h4>
                    <div className="service-grid" style={{ marginTop: '1rem', gridTemplateColumns: 'repeat(3, 1fr)' }}>
                        <ServiceCard label="HH with access to basic safe water supply" value={v.wash_safe_water} type="infant" percentage={pctOf(v.pctWaterSupply, v.wash_safe_water, TotalHH)} />
                        <ServiceCard label="HH with managed sanitation services" value={v.wash_sanitation_mgt} type="infant" percentage={pctOf(v.pctSanitation, v.wash_sanitation_mgt, TotalHH)} />
                        <ServiceCard label="HH with safe drinking water" value={v.wash_safe_drinking} type="infant" percentage={pctOf(v.pctSafeDrinking, v.wash_safe_drinking, TotalHH)} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
                        <ServiceCard label="Zero Open Defecation (ZOD) Barangays" value={v.wash_zod_barangays} type="infant" percentage={pctOf(v.pctZodBrgy, v.wash_zod_barangays, TotalBrgys)} />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
                        <CountGroupCard title="Water Source Levels" total={TotalHH} items={[
                            { label: 'Level 1 (Point Source)', val: v.wash_safe_water_l1, pct: v.pctL1 },
                            { label: 'Level 2 (Communal Faucet System)', val: v.wash_safe_water_l2, pct: v.pctL2 },
                            { label: 'Level 3 (Waterworks System)', val: v.wash_safe_water_l3, pct: v.pctL3 }
                        ]} />
                        <CountGroupCard title="Sanitation Types" total={TotalHH} items={[
                            { label: 'Septic Tanks', val: v.wash_bs_flush_septic, pct: v.pctSeptic },
                            { label: 'Sewer System', val: v.wash_bs_flush_sewer, pct: v.pctSewer },
                            { label: 'Ventilated Improved Pit Latrines', val: v.wash_bs_vip, pct: v.pctVip }
                        ]} />
                    </div>
                </div>

                {/* SECTION 2: ECCD & 4PS */}
                <div className="chart-card">
                    <h4 style={{ borderBottom: '2px solid var(--orange-header)', paddingBottom: '0.5rem' }}>Social Protection (ECCD &amp; 4Ps)</h4>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginTop: '1rem' }}>
                        <CountGroupCard title="ECCD Enrollment" total={v.eccd_enrolled_total} items={[
                            { label: 'Total Enrolled', val: v.eccd_enrolled_total, pct: v.pctEccEnroll },
                            { label: 'Ages 2 to <4', val: v.eccd_2_4y, pct: v.pctEcc2to4 },
                            { label: 'Ages 4 to <5', val: v.eccd_4_5y, pct: v.pctEcc4to5 },
                            { label: 'Ages 3 to <5', val: v.eccd_3_5y, pct: v.pctEcc3to5 }
                        ]} />
                        <CountGroupCard title="Program Reach" items={[
                            { label: 'Daycare Centers', val: v.eccd_daycare_brgy },
                            { label: '4Ps Mother with child', val: v.ffg_4ps_female },
                            { label: '4Ps Children', val: v.fcu_4ps_children }
                        ]} />
                        <CountGroupCard title="Infrastructure & Personnel" items={[
                            { label: 'Improved Facilities', val: v.eccd_improved },
                            { label: 'Child Dev. Workers', val: v.eccd_CDW },
                            { label: '4Ps IP Households', val: v.hhip4pspop_fhis }
                        ]} />
                    </div>
                </div>

                {/* SECTION 3: IP SERVICES */}
                <div className="chart-card">
                    <h4 style={{ borderBottom: '2px solid var(--accent-color)', paddingBottom: '0.5rem' }}>Indigenous Peoples Services</h4>
                    <div className="service-grid" style={{ marginTop: '1rem', gridTemplateColumns: 'repeat(2, 1fr)' }}>
                        <ServiceCard label="Municipal IP Coverage" value={v.pctMunIPCoverage} type="maternal" suffix="%" showPct={false} />
                        <ServiceCard label="IP HH (PMNP)" value={v.ip_hh_pmnp} type="maternal" percentage={pctOf(v.pctIphhPmnp, v.ip_hh_pmnp, TotalHH)} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
                        <CountGroupCard title="Health Access" items={[
                            { label: 'IP ANC Access', val: v.ip_anc },
                            { label: 'IP PNC Access', val: v.ip_pnc },
                            { label: 'IP IYCF Access', val: v.ip_iycf }
                        ]} />
                        <CountGroupCard title="Other Support" items={[
                            { label: 'Micronutrient Supp.', val: v.ip_ms },
                            { label: 'Women in ECCD', val: v.ip_eccdm },
                            { label: 'Children in ECCD', val: v.ip_eccdc }
                        ]} />
                    </div>
                </div>
            </div>
        </div>
    );
};

const ServiceCard = ({ label, value, type, percentage, showPct = true, suffix = '' }) => (
    <div className={`service-card ${type}`} style={{ padding: '1.25rem', position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        {showPct && percentage != null && (
            <div className="coverage-perc" style={{ position: 'absolute', top: '10px', right: '10px' }}>
                {displayPercent(percentage)}
            </div>
        )}
        <div className="service-label" style={{ fontSize: '0.75rem', fontWeight: '600', paddingRight: '40px' }}>{label}</div>
        <div className="service-value" style={{ fontSize: '2rem', marginTop: '0.5rem', color: 'var(--primary-dark)' }}>
            {value == null ? '—' : `${displayNumber(value)}${suffix}`}
        </div>
    </div>
);

const CountGroupCard = ({ title, items, total }) => (
    <div style={{
        padding: '1rem',
        background: 'var(--bg-light)',
        borderRadius: '8px',
        border: '1px solid var(--border-color)',
        height: '100%',
        boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.02)'
    }}>
        <h5 style={{
            margin: '0 0 0.75rem 0',
            color: 'var(--text-light)',
            fontSize: '0.75rem',
            borderBottom: '1px solid var(--border-color)',
            paddingBottom: '6px',
            textTransform: 'uppercase',
            letterSpacing: '0.5px'
        }}>
            {title}
        </h5>
        {items.map(i => {
            const numericVal = Number(i.val) || 0;
            let perc = null;
            if (i.pct != null) perc = i.pct;
            else if (total > 0 && numericVal > 0) perc = +((numericVal / total) * 100).toFixed(1);
            return (
                <div key={i.label} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.85rem' }}>
                    <span style={{ color: 'var(--text-dark)' }}>{i.label}</span>
                    <span style={{ fontWeight: '700', color: 'var(--primary-dark)' }}>
                        {numericVal.toLocaleString()}{perc !== null && perc !== 100 ? ` (${perc}%)` : ''}
                    </span>
                </div>
            );
        })}
    </div>
);

export default NutritionSensitiveWidget;
