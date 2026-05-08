const fileInput = document.getElementById('fileInput');
const sampleButton = document.getElementById('sampleButton');
const summaryEl = document.getElementById('summary');
const analysisEl = document.getElementById('analysis');
const highSpendEl = document.getElementById('highSpend');
const ctx = document.getElementById('categoryChart').getContext('2d');
let categoryChart = null;

fileInput.addEventListener('change', handleFileUpload);
sampleButton.addEventListener('click', loadSampleStatement);

function handleFileUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => processStatement(file.name, reader.result);
    reader.readAsText(file);
}

function loadSampleStatement() {
    const sampleData = `Date,Description,Amount,Category\n2026-05-01,Monthly rent,-1600,Housing\n2026-05-03,Supermarket,-320,Groceries\n2026-05-05,Electricity bill,-150,Utilities\n2026-05-07,Dinner at restaurant,-85,Food & Dining\n2026-05-09,Gas station,-70,Transport\n2026-05-12,Online shopping,-220,Shopping\n2026-05-16,Health insurance,-180,Insurance\n2026-05-20,Coffee shop,-18,Food & Dining\n2026-05-22,Internet,-60,Utilities\n2026-05-26,Movie tickets,-40,Entertainment\n2026-05-28,Train ticket,-52,Transport\n2026-05-30,Phone bill,-55,Utilities`;
    processStatement('sample.csv', sampleData);
}

function processStatement(filename, text) {
    let records = [];
    try {
        if (filename.toLowerCase().endsWith('.json')) {
            records = JSON.parse(text);
        } else {
            records = parseCSV(text);
        }
    } catch (error) {
        displayError('Could not parse the statement. Please upload valid CSV or JSON.');
        return;
    }

    const normalized = normalizeRecords(records);
    if (!normalized.length) {
        displayError('No valid spending records were found.');
        return;
    }

    renderInsights(normalized);
}

function parseCSV(csvText) {
    const rows = csvText.trim().split(/\r?\n/).filter(Boolean);
    if (!rows.length) return [];

    const headers = rows[0].split(',').map(h => h.trim());
    return rows.slice(1).map(row => {
        const values = row.split(',').map(v => v.trim());
        return headers.reduce((acc, header, index) => {
            acc[header] = values[index] ?? '';
            return acc;
        }, {});
    });
}

function normalizeRecords(rawRecords) {
    return rawRecords.map(item => {
        const dateValue = item.Date || item.date || item.transactionDate || '';
        const description = item.Description || item.description || item.Memo || item.memo || '';
        const amountValue = item.Amount || item.amount || item.TransactionAmount || item.transactionAmount || '';
        const category = item.Category || item.category || guessCategory(description);
        const amount = parseFloat(String(amountValue).replace(/[^0-9.-]/g, ''));

        return {
            date: dateValue,
            description,
            amount: Number.isNaN(amount) ? 0 : amount,
            category: category || 'Other'
        };
    }).filter(record => record.amount !== 0 && record.description);
}

function guessCategory(description) {
    const text = String(description).toLowerCase();
    const categories = [
        { name: 'Housing', terms: ['rent', 'mortgage', 'apartment', 'landlord', 'housing'] },
        { name: 'Groceries', terms: ['supermarket', 'grocery', 'market', 'food store', 'aldi', 'walmart', 'costco'] },
        { name: 'Utilities', terms: ['electricity', 'water', 'gas', 'internet', 'phone', 'utility', 'bill'] },
        { name: 'Transport', terms: ['uber', 'lyft', 'gas station', 'train', 'bus', 'taxi', 'transport'] },
        { name: 'Food & Dining', terms: ['restaurant', 'cafe', 'coffee', 'diner', 'dining', 'pizza', 'burger'] },
        { name: 'Shopping', terms: ['amazon', 'store', 'mall', 'shop', 'department store', 'shopping'] },
        { name: 'Entertainment', terms: ['movie', 'cinema', 'concert', 'netflix', 'spotify', 'entertainment'] },
        { name: 'Health', terms: ['doctor', 'pharmacy', 'hospital', 'health', 'insurance', 'dentist'] },
        { name: 'Travel', terms: ['hotel', 'airline', 'flight', 'travel', 'booking', 'trip'] }
    ];

    const matched = categories.find(category => category.terms.some(term => text.includes(term)));
    return matched ? matched.name : '';
}

function renderInsights(records) {
    const total = records.reduce((sum, record) => sum + record.amount, 0);
    const positiveTotal = records.filter(r => r.amount > 0).reduce((sum, record) => sum + record.amount, 0);
    const negativeTotal = records.filter(r => r.amount < 0).reduce((sum, record) => sum + record.amount, 0);

    const categories = records.reduce((acc, record) => {
        const key = record.category || 'Other';
        acc[key] = (acc[key] || 0) + record.amount;
        return acc;
    }, {});

    const categoryList = Object.entries(categories)
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));

    const highSpend = categoryList.slice(0, 3).map(item => ({
        title: item.name,
        amount: item.amount
    }));

    summaryEl.innerHTML = `
        <div class="card-row">
            <div class="metric"><strong>${formatCurrency(total)}</strong><span>Total net spend</span></div>
            <div class="metric"><strong>${formatCurrency(negativeTotal)}</strong><span>Total expenses</span></div>
            <div class="metric"><strong>${formatCurrency(positiveTotal)}</strong><span>Total income / credits</span></div>
        </div>
    `;

    analysisEl.innerHTML = `
        <div class="insight-item"><strong>Top category:</strong> ${categoryList[0]?.name || 'None'} with ${formatCurrency(categoryList[0]?.amount || 0)} spent.</div>
        <div class="insight-item"><strong>Most frequent spend type:</strong> ${guessMostFrequentCategory(records)}</div>
        <div class="insight-item"><strong>Total transactions:</strong> ${records.length}</div>
    `;

    highSpendEl.innerHTML = highSpend.map(item => `
        <div class="high-spend-item"><strong>${item.title}</strong><div>${formatCurrency(item.amount)} spent</div></div>
    `).join('');

    drawCategoryChart(categoryList);
}

function guessMostFrequentCategory(records) {
    const counts = records.reduce((acc, record) => {
        const key = record.category || 'Other';
        acc[key] = (acc[key] || 0) + 1;
        return acc;
    }, {});
    const ordered = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    return ordered[0] ? `${ordered[0][0]} (${ordered[0][1]} transactions)` : 'No category data';
}

function drawCategoryChart(categoryList) {
    const labels = categoryList.map(item => item.name);
    const values = categoryList.map(item => Math.abs(item.amount));

    if (categoryChart) {
        categoryChart.destroy();
    }

    categoryChart = new Chart(ctx, {
        type: 'pie',
        data: {
            labels,
            datasets: [{
                data: values,
                backgroundColor: [
                    '#1d4ed8', '#2563eb', '#3b82f6', '#60a5fa', '#38bdf8', '#22d3ee', '#0ea5e9', '#818cf8', '#a855f7', '#ec4899'
                ],
                borderWidth: 1,
                borderColor: '#ffffff'
            }]
        },
        options: {
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        color: '#0f172a'
                    }
                }
            },
            responsive: true,
            maintainAspectRatio: false
        }
    });
}

function formatCurrency(value) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
}

function displayError(message) {
    summaryEl.innerHTML = `<div class="insight-item"><strong>Error:</strong> ${message}</div>`;
    analysisEl.innerHTML = '';
    highSpendEl.innerHTML = '';
    if (categoryChart) {
        categoryChart.destroy();
        categoryChart = null;
    }
}
