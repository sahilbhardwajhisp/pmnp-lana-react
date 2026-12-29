import React, { useState, useEffect, useMemo } from 'react';
import Layout from '../components/Layout';
import Filters from '../components/Filters';
import { CONFIG } from '../config/config';
import { AlertCircle } from 'lucide-react';
import Sidebar from '../components/Sidebar';
import Pagination from '../components/Pagination';
import DashboardWidgets from '../components/dashboards/DashboardWidgets';
import DashboardTable from '../components/dashboards/DashboardTable';
import DashboardSkeleton from '../components/DashboardSkeleton';

import { getCachedData, saveToCache } from '../utils/offlineCache';
import { mapToPSGC } from '../utils/psgcMapper';
import { GEO_DATA } from '../data/geo-data';

const GenericDashboard = ({ config }) => {
    const jsonModules = import.meta.glob('../data/combined/*.json');
    const GSHEET_URL_235 = import.meta.env.VITE_GSHEET_URL_235;
    const GSHEET_URL_BARMM = import.meta.env.VITE_GSHEET_URL_BARMM;

const normalize235Data = (sheetData) => {
        const normalized = [];
        if (!Array.isArray(sheetData)) return normalized;

        sheetData.forEach((row, index) => {
            if (index === 0) {
                console.log('[GSheet] normalize235Data first row keys:', Object.keys(row));
            }

            if (!row["Name of Municipality"] || row["Name of Municipality"] === "TOTAL") return;
            if (row["PDO 1_Numerator"] === "PDO 1") return;

            const indicators = {};
            Object.keys(row).forEach(key => {
                if (/_Numerator$|_Denominator$|_Percentage$/i.test(key)) {
                    let rawValue = row[key];
                    if (rawValue === "#REF!" || rawValue === null || rawValue === undefined || rawValue === "") {
                        rawValue = "0";
                    }
                    indicators[key] = parseFloat(String(rawValue).replace(/,/g, '')) || 0;
                }
            });

            normalized.push({
                ...row,
                indicators
            });
        });

        return normalized;
    };

    const normalizeBarmmData = (barmmData) => {
        const unpivoted = [];
        const quarters = ['Q1', 'Q2', 'Q3', 'Q4'];

        barmmData.forEach((row, index) => {
            if (index === 0) {
                console.log('[GSheet] normalizeBarmmData first row keys:', Object.keys(row));
            }
            // 1. SKIP TOTAL & METADATA ROWS
            if (!row["Name of Municipality"] || row["Name of Municipality"] === "TOTAL") return;
            if (row["PDO 1_Q1_numerator"] === "PDO 1") return;

            quarters.forEach(q => {
                const standardizedRow = {
                    // Geography keys matching your PSGC mapping
                    "Name of Region": row["Name of Region"] || "AUTONOMOUS REGION IN MUSLIM MINDANAO (BARMM)",
                    "Name of Province": row["Name of Province"],
                    "Name of Municipality": row["Name of Municipality"],
                    "quarter": q,
                    "year": row["Year"] || "2024",
                    // The RF Widget looks specifically for this object
                    "indicators": {} 
                };

                let hasDataForQuarter = false;

                // 2. EXTRACT AND CLEAN INDICATORS
                Object.keys(row).forEach(key => {
                    if (key.includes(`_${q}_`)) {
                        const parts = key.split(`_${q}_`); 
                        if (parts.length === 2) {
                            // Convert "numerator" -> "Numerator"
                            const suffix = parts[1].charAt(0).toUpperCase() + parts[1].slice(1);
                            const indicatorName = parts[0]; // e.g., "PDO 1"
                            const newKey = `${indicatorName}_${suffix}`;
                            
                            // CLEANING: Handle #REF!, commas, and nulls
                            let rawValue = row[key];
                            if (rawValue === "#REF!" || rawValue === null || rawValue === undefined || rawValue === "") {
                                rawValue = "0";
                            }
                            
                            // Remove commas and convert to actual number for math
                            const cleanValue = parseFloat(String(rawValue).replace(/,/g, '')) || 0;

                            standardizedRow.indicators[newKey] = cleanValue;
                            
                            if (cleanValue > 0) {
                                hasDataForQuarter = true;
                            }
                        }
                    }
                });

                // 3. CALCULATE PERCENTAGES (Crucial for the Gauge Charts)
                // This loop looks for every Numerator we just added and finds its Denominator
                Object.keys(standardizedRow.indicators).forEach(key => {
                    if (key.endsWith("_Numerator")) {
                        const baseName = key.replace("_Numerator", "");
                        const num = standardizedRow.indicators[`${baseName}_Numerator`] || 0;
                        const den = standardizedRow.indicators[`${baseName}_Denominator`] || 0;
                        
                        // Create the Percentage key the RF widget expects
                        standardizedRow.indicators[`${baseName}_Percentage`] = den > 0 ? (num / den) * 100 : 0;
                    }
                });

                if (hasDataForQuarter) {
                    unpivoted.push(standardizedRow);
                }
            });
        });

        return unpivoted;
    };
    
    
    const norm = (v) => String(v ?? '').trim();

    const getFormTarget = () =>
        config.id === 'nutrition_specific' || config.id === 'nutrition_sensitive'
            ? 'service_delivery'
            : config.id;

    const loadOdkProjectData = async (projectId, fileTarget) => {
        try {
            const formId = config.endpoint
                ? config.endpoint.replace('.svc', '')
                : fileTarget;
            const path = `v1/projects/${projectId}/forms/${formId}.svc/Submissions?$top=1000`;
            const proxyBase = CONFIG.PROXY_SERVER || '';
            const url = `${proxyBase}/proxy?path=${encodeURIComponent(path)}`;

            const res = await fetch(url);
            if (!res.ok) throw new Error(res.status);

            const json = await res.json();
            const arr = json.value || [];

            await saveToCache(fileTarget, projectId, arr);

            return arr.map(item => ({
                ...item,
                __projectId: projectId,
                __source: 'odk'
            }));
        } catch (err) {
            console.warn(`Fetch failed P${projectId}`, err);
            const cached = await getCachedData(fileTarget, projectId);
            return (cached || []).map(item => ({
                ...item,
                __projectId: projectId,
                __source: 'cache'
            }));
        }
    };

    const loadJsonData = async (fileTarget) => {
        try {
            const match = Object.entries(jsonModules).find(([p]) =>
                p.endsWith(`/${fileTarget}.json`)
            );

            if (!match) return [];

            const [, loader] = match;
            const mod = await loader();
            return mod.default || [];
        } catch (e) {
            console.warn('JSON load failed', e);
            return [];
        }
    };

    const loadGSheetData = async () => {
        const cacheId = config.id || 'results_framework';

        try {
            const [res235, resBarmm] = await Promise.all([
            GSHEET_URL_235 ? fetch(GSHEET_URL_235) : Promise.resolve({ ok: true, json: () => Promise.resolve([]) }),
            GSHEET_URL_BARMM ? fetch(GSHEET_URL_BARMM) : Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
        ]);

        console.log('[GSheet] 235 URL:', GSHEET_URL_235, 'status:', res235?.status ?? 'n/a');
        console.log('[GSheet] BARMM URL:', GSHEET_URL_BARMM, 'status:', resBarmm?.status ?? 'n/a');

        const json235 = res235 && res235.ok ? await res235.json() : [];
        const jsonBarMM = resBarmm && resBarmm.ok ? await resBarmm.json() : [];

        if (res235 && !res235.ok) console.warn('[GSheet] 235 sheet fetch failed with status', res235.status);
        if (resBarmm && !resBarmm.ok) console.warn('[GSheet] BARMM sheet fetch failed with status', resBarmm.status);

        console.log('[GSheet] 235 row count:', json235.length);
        console.log('[GSheet] BARMM row count:', jsonBarMM.length);

        if (jsonBarMM.length > 0) {
            console.log('[GSheet] BARMM first row keys:', Object.keys(jsonBarMM[0]));
        }

        const normalized235 = normalize235Data(json235);
        const standardizedBARMM = normalizeBarmmData(jsonBarMM);

        console.log('[GSheet] normalized235 count:', normalized235.length);
        console.log('[GSheet] standardizedBARMM count:', standardizedBARMM.length);

        const combinedJson = [...normalized235, ...standardizedBARMM];
        const records = (combinedJson || []).flatMap((row, idx) => {
                if (idx === 0) {
                    console.log('[GSheet] First row keys:', Object.keys(row));
                    console.log('[GSheet] First row sample:', row);
                }

                const geo = mapToPSGC(
                    row['Name of Region'],
                    row['Name of Province'],
                    row['Name of Municipality']
                );

                const rawTimePeriod = row.quarter ? `${row.quarter} ${row.year}` : findGSheetTimePeriod(row);
                const { quarter: cleanQuarter, year: cleanYear } = parseQuarterYear(rawTimePeriod);

                const base = {
                    site_info: {
                        region: geo.region,
                        province: geo.province,
                        municipality: geo.municipality,
                        region_label: row['Name of Region'],
                        province_label: row['Name of Province'],
                        municipality_label: row['Name of Municipality'],
                        year: cleanYear,
                        quarter: cleanQuarter,
                        isMapped: !geo.fallback
                    },
                    indicators: row.indicators || row,
                    __source: 'gsheet',
                    normalizedDate: new Date()
                };

                return [
                    { ...base, dataCategory: 'real', site_info: { ...base.site_info, real_training: '1' } },
                    { ...base, dataCategory: 'training', site_info: { ...base.site_info, real_training: '0' } }
                ];
            });

            console.log(`[GSheet] Loaded ${records.length} records (with real/training duplicates)`);
            const unmappedCount = records.filter(d => d.site_info.isMapped === false).length;
            if (unmappedCount > 0) {
                console.warn(`[GSheet] ⚠️ ${unmappedCount} records failed PSGC mapping (fallback used)`);
            }

            saveToCache(cacheId, null, records);
            return records;
        } catch (e) {
            console.error('GSheet fetch failed', e);
            const cached = await getCachedData(cacheId);
            return (cached || []).map(item => ({
                ...item,
                __source: 'cache'
            }));
        }
    };

    const findGSheetTimePeriod = (row) => {
        if (!row || typeof row !== 'object') return '';

        const explicitKey = Object.keys(row).find((key) =>
            /^(year|a|time[_\s]?period|period|quarter|quarter[_\s]?year)$/i.test(key)
        );
        if (explicitKey) {
            const value = String(row[explicitKey] ?? '').trim();
            if (value) return value;
        }

        const candidate = Object.values(row)
            .map(value => String(value ?? '').trim())
            .find(value => /^(q[1-4][.\-\s]?\d{4}|[1-4][.\-\s]?\d{4}|\d{4})$/i.test(value));

        return candidate || '';
    };

    const parseQuarterYear = (value) => {
        const raw = String(value ?? '').trim();
        const normalized = raw.toUpperCase();

        const qMatch = normalized.match(/Q([1-4])[.\-\s]?(\d{4})/);
        if (qMatch) {
            return { quarter: qMatch[1], year: qMatch[2] };
        }

        const numericMatch = normalized.match(/^([1-4])[.\-\s]?(\d{4})$/);
        if (numericMatch) {
            return { quarter: numericMatch[1], year: numericMatch[2] };
        }

        const yearMatch = normalized.match(/(\d{4})/);
        if (yearMatch) {
            return { quarter: '', year: yearMatch[1] };
        }

        return { quarter: '', year: '' };
    };

    const getRegionLabelFromCode = (code) => {
        if (!code) return '';
        const region = GEO_DATA.regions.find(r => r.code === code);
        return region?.label || '';
    };

    const getProvinceLabelFromCode = (code) => {
        if (!code) return '';
        return Object.values(GEO_DATA.provinces)
            .flat()
            .find(p => p.code === code)
            ?.label || '';
    };

    const getMunicipalityLabelFromCode = (code) => {
        if (!code) return '';
        for (const regionCode of Object.keys(GEO_DATA.municipalities)) {
            const regionProvinces = GEO_DATA.municipalities[regionCode];
            for (const provinceCode of Object.keys(regionProvinces)) {
                const municipality = regionProvinces[provinceCode].find(m => m.code === code);
                if (municipality) return municipality.label;
            }
        }
        return '';
    };

    const [filterValues, setFilterValues] = useState({
        region: '',
        province: '',
        municipality: '',
        year: '',
        quarter: ''
    });
    // A widget can put an action beside the filters without fetching its figures twice.
    const [actionsTarget, setActionsTarget] = useState(null);
    const hasCsvExport = config.id === 'demographic_socioeconomic';
    // The analytics widgets expect '01' for official data; it is not a user preference.
    const filters = useMemo(() => ({ ...filterValues, real_training: '01' }), [filterValues]);

    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        let isMounted = true; // Added cleanup flag declaration

        const loadData = async () => {
            setLoading(true);
            setError(null);

            const isGSheetModule = config.id === 'results_framework' || config.isGSheet;
            const fileTarget = getFormTarget();

            try {
                // 1. Concurrent Fetching (Concurrent Promise.all)
                const [p1Data, p4Data, jsonData, gsheetData] = await Promise.all([
                    !isGSheetModule ? loadOdkProjectData('1', fileTarget) : Promise.resolve([]),
                    !isGSheetModule ? loadOdkProjectData('4', fileTarget) : Promise.resolve([]),
                    loadJsonData(fileTarget),
                    isGSheetModule ? loadGSheetData() : Promise.resolve([])
                ]);

                // 2. Tagging Sources
                const taggedP1 = p1Data.map(item => ({ ...item, __projectId: '1', __source: item.__source || 'odk' }));
                const taggedP4 = p4Data.map(item => ({ ...item, __projectId: '4', __source: item.__source || 'odk' }));
                const taggedJson = jsonData.map(item => ({ ...item, __projectId: '4', __source: 'json' }));

                // 3. Normalize Standard Data (ODK + JSON)
                const normalizedStandard = [...taggedP1, ...taggedP4, ...taggedJson].map(item => {
                    const site = item.site_info || {};
                    const rtFlag = norm(site.real_training);
                    const projectId = String(item.__projectId || '');

                    let dataCategory = 'training'; // Default starting point

                    // Explicit Condition for Project 4 (and JSON)
                    if (projectId === '4') {
                        if (rtFlag === '1' || rtFlag === '01') {
                            dataCategory = 'real';
                        } else if (rtFlag === '0' || rtFlag === '00') {
                            dataCategory = 'training';
                        }
                    } 
                    // Project 1 (and anything else) stays 'training'

                    const dateVal = item.SubmissionDate || item.__system?.submissionDate || item.starttime || item.normalizedDate;

                    return {
                        ...item,
                        site_info: site,
                        normalizedDate: dateVal ? new Date(dateVal) : new Date(0),
                        dataCategory: dataCategory
                    };
                });

                // 4. Normalize GSheet (Permanent Occasion - show in both)
                const normalizedGSheet = gsheetData.flatMap(item => [
                    { ...item, dataCategory: 'real', __source: 'gsheet', normalizedDate: new Date() },
                    { ...item, dataCategory: 'training', __source: 'gsheet', normalizedDate: new Date() }
                ]);

                // 5. Merge and DEDUP
                const priority = { odk: 3, cache: 3, json: 2, gsheet: 1 };

                const makeKey = (item, includeQuarter) => {
                    const site = item.site_info || {};
                    const parts = [
                        norm(site.site_name || site.municipality || site.municipality_label || item.site_name || item.municipality),
                        norm(site.year || item.year)
                    ];
                    if (includeQuarter) parts.push(norm(site.quarter || item.quarter));
                    parts.push(item.dataCategory);
                    return parts.join('|');
                };

                // 5a. Dedup the standard records (ODK/JSON)
                const map = new Map();
                normalizedStandard.forEach(item => {
                    const key = makeKey(item, true);
                    const existing = map.get(key);
                    if (!existing) {
                        map.set(key, item);
                        return;
                    }

                    const sourcePriority = priority[item.__source] || 0;
                    const existingPriority = priority[existing.__source] || 0;
                    if (
                        sourcePriority > existingPriority ||
                        (sourcePriority === existingPriority && item.normalizedDate > existing.normalizedDate)
                    ) {
                        map.set(key, item);
                    }
                });

                // 5b. GSheet records fill remaining gaps (lowest priority source)
                normalizedGSheet.forEach(item => {
                    const key = makeKey(item, true);
                    const existing = map.get(key);
                    if (!existing) {
                        map.set(key, item);
                        return;
                    }
                    const sourcePriority = priority[item.__source] || 0;
                    const existingPriority = priority[existing.__source] || 0;
                    if (sourcePriority > existingPriority ||
                        (sourcePriority === existingPriority && item.normalizedDate > existing.normalizedDate)) {
                        map.set(key, item);
                    }
                });

                // Convert map back to array and sort (fixes undefined finalData error)
                const finalData = Array.from(map.values()).sort(
                    (a, b) => b.normalizedDate - a.normalizedDate
                );

                if (isMounted) setData(finalData);

            } catch {
                if (isMounted) setError("Error loading data.");
            } finally {
                if (isMounted) setLoading(false);
            }
        };

        loadData();

        return () => {
            isMounted = false; // Cleanup flag
        };

    }, [config.id]); // eslint-disable-line react-hooks/exhaustive-deps -- loadOdkProjectData/loadJsonData/loadGSheetData/getFormTarget are re-created each render; listing them would re-run the fetch loop

    const usePSGCFilters = config.id === 'results_framework' || config.isGSheet;

    // 🔹 FILTERING
    const filteredData = useMemo(() => {
        const filterRegionLabel = getRegionLabelFromCode(filters.region);
        const filterProvinceLabel = getProvinceLabelFromCode(filters.province);
        const filterMunicipalityLabel = getMunicipalityLabelFromCode(filters.municipality);
        const BARMM_REGION_CODE = '190000000';

        return data.filter(item => {
            if (item.dataCategory !== 'real') return false;
            const site = item.site_info || {};
            const siteRegionLabel = norm(site.region_label || site.region || '');
            const siteProvinceLabel = norm(site.province_label || site.province || '');
            const siteMunicipalityLabel = norm(site.municipality_label || site.municipality || '');

            if (config.id === 'results_framework' && !filters.region) {
                const isBarmm = site.region === BARMM_REGION_CODE || 
                                norm(site.region_label).includes("BARMM");
                if (isBarmm) return false;
            }

            if (filters.region) {
                if (usePSGCFilters) {
                    const regionMatches = site.region === filters.region || (
                        !site.region && siteRegionLabel && siteRegionLabel === norm(filterRegionLabel)
                    );
                    if (!regionMatches) return false;
                } else {
                    const match = site.region === filters.region || siteRegionLabel === norm(filterRegionLabel);
                    if (!match) return false;
                }
            }

            if (filters.province) {
                if (usePSGCFilters) {
                    const provinceMatches = site.province === filters.province || (
                        !site.province && siteProvinceLabel && siteProvinceLabel === norm(filterProvinceLabel)
                    );
                    if (!provinceMatches) return false;
                } else {
                    const match = site.province === filters.province || siteProvinceLabel === norm(filterProvinceLabel);
                    if (!match) return false;
                }
            }

            if (filters.municipality) {
                if (usePSGCFilters) {
                    const municipalityMatches = site.municipality === filters.municipality || (
                        !site.municipality && siteMunicipalityLabel && siteMunicipalityLabel === norm(filterMunicipalityLabel)
                    );
                    if (!municipalityMatches) return false;
                } else {
                    const match = site.municipality === filters.municipality || siteMunicipalityLabel === norm(filterMunicipalityLabel);
                    if (!match) return false;
                }
            }

            if (filters.year && norm(site.year) !== norm(filters.year)) return false;

            if (config.id === 'results_framework' && filters.quarter) {
                if (norm(site.quarter) !== norm(filters.quarter)) return false;
            }

            return true;
        });
    }, [data, filters, config.id, usePSGCFilters]);

    // 🔹 STATS
    const stats = useMemo(() => ({ total: filteredData.length }), [filteredData]);

    return (
        <Layout footerContent={<Pagination currentFormId={config.id} />}>
            <Filters onFilterChange={setFilterValues} currentModule={config.id}
                actionsRef={hasCsvExport ? setActionsTarget : undefined} />

            <div className="welcome-banner" style={{ display: 'flex', alignItems: 'center', minHeight: '3rem', textAlign: 'start' }}>
                <h2>{config.name}</h2>
            </div>

            <main className="main-content">
                {error && <div className="error-message"><AlertCircle size={20} /> {error}</div>}
                {loading ? <DashboardSkeleton /> : (
                    <>
                        <div className="content-grid">
                            <Sidebar />
                            <div className="dashboard-main">
                                <DashboardWidgets config={config} data={filteredData} stats={stats} filters={filters} actionsTarget={actionsTarget} />
                            </div>
                        </div>
                        
                        {/* 🔹 Recent Records section — temporarily commented out (2026-07-08), to be revisited later.
                        {CONFIG.SHOW_RECENT_SUBMISSIONS && (
                            <div className="data-section">
                                <div className="data-header">
                                    <h3>Recent Records</h3>
                                    <span className="badge">Total Displayed: {filteredData.length}</span>
                                </div>
                                <DashboardTable config={config} data={filteredData} />
                            </div>
                        )}
                        */}
                    </>
                )}
            </main>
        </Layout>
    );
};

export default GenericDashboard;
