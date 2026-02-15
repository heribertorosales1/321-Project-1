// Optimized Leaflet Initialization
const map = L.map('map', { preferCanvas: true }).setView([37.8, -96], 4);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);

let processedData = [];
let markerLayer = L.layerGroup().addTo(map);

document.addEventListener('DOMContentLoaded', init);

async function init() {
    const loadFile = (path) => new Promise(res => {
        Papa.parse(path, { download: true, header: true, skipEmptyLines: true, complete: res });
    });

    try {
        const [locRes, debtRes, unempRes] = await Promise.all([
            loadFile("data/National_Incorporated_Places_and_Counties.csv"),
            loadFile("data/household-debt-by-county.csv"),
            loadFile("data/unemployment-by-county.csv")
        ]);

        // Create Fast Lookup Maps
        const locLookup = {};
        locRes.data.forEach(l => { locLookup[l.FIPS?.toString().padStart(5, '0')] = l; });

        const unempLookup = {};
        unempRes.data.forEach(u => {
            if (u.Attribute === 'Unemployment_rate_2023') {
                unempLookup[u.FIPS_Code?.toString().padStart(5, '0')] = parseFloat(u.Value) || 4.0;
            }
        });

        // Pre-Calculate Risk Scores
        processedData = debtRes.data.filter(d => d.year === "2025").map(row => {
            const fips = row.area_fips.toString().padStart(5, '0');
            const debt = parseFloat(row.high) || 0;
            const unemp = unempLookup[fips] || 4.0;
            const loc = locLookup[fips];

            if (!loc || isNaN(loc['Primary Lat Dec'])) return null;

            // THE FORMULA: (Debt * 60%) + (Unemployment * 40%)
            const score = (debt * 0.6) + (unemp * 0.4);
            
            let cat = "low", status = "Stable";
            if (score > 3.2) { cat = "high"; status = "Critical"; }
            else if (score >= 2.5) { cat = "verge"; status = "Elevated"; }

            return {
                name: loc.Name,
                lat: parseFloat(loc['Primary Lat Dec']),
                lng: parseFloat(loc['Primary Long Dec']),
                score: score.toFixed(2),
                debt: debt.toFixed(2),
                unemp: unemp.toFixed(1),
                cat, status
            };
        }).filter(d => d !== null);

        updateDashboard("all");
    } catch (e) { console.error("Data Load Error:", e); }
}

function updateDashboard(filterValue) {
    markerLayer.clearLayers();
    const listContainer = document.getElementById('risk-list');
    listContainer.innerHTML = "";
    const fragment = document.createDocumentFragment();

    processedData.forEach(d => {
        if (filterValue === "all" || filterValue === d.cat) {
            const color = d.cat === "high" ? "#e74c3c" : d.cat === "verge" ? "#f1c40f" : "#2ecc71";
            
            // Map Circle
            L.circleMarker([d.lat, d.lng], {
                radius: 6, fillColor: color, color: "#fff", weight: 0.5, fillOpacity: 0.8
            }).addTo(markerLayer).bindPopup(`
                <div style="min-width:180px">
                    <strong style="font-size:1.1rem">${d.name}</strong><br>
                    <span style="color:${color}; font-weight:bold">${d.status.toUpperCase()} RISK</span>
                    <hr>
                    <b>Risk Score: ${d.score}</b><br>
                    <small>(Calculated via Double-Trigger Index)</small><br>
                    <ul style="padding-left:15px; margin-top:8px; font-size:0.85rem">
                        <li>Debt Index: ${d.debt}</li>
                        <li>Unemployment: ${d.unemp}%</li>
                    </ul>
                </div>
            `);

            // Sidebar Card
            const card = document.createElement('div');
            card.className = `risk-card ${d.cat}-card`;
            card.innerHTML = `
                <strong>${d.name}</strong><br>
                <span>Risk Score: <b>${d.score}</b></span><br>
                <small>Status: ${d.status}</small>
            `;
            fragment.appendChild(card);
        }
    });
    listContainer.appendChild(fragment);
}