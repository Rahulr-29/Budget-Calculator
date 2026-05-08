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
    const extension = file.name.toLowerCase().split('.').pop();

    if (extension === 'pdf') {
        reader.onload = async () => {
            try {
                const records = await parsePdfStatement(reader.result);
                processStatement('uploaded.pdf', records);
            } catch (error) {
                displayError('Could not parse the PDF statement. Please upload a statement with date, description, and amount information.');
            }
        };
        reader.readAsArrayBuffer(file);
        return;
    }

    reader.onload = () => processStatement(file.name, reader.result);
    reader.readAsText(file);
}

function loadSampleStatement() {
    const sampleData = `Date,Description,Amount,Category\n2026-05-01,Monthly rent,-1600,Housing\n2026-05-03,Supermarket,-320,Groceries\n2026-05-05,Electricity bill,-150,Utilities\n2026-05-07,Dinner at restaurant,-85,Food & Dining\n2026-05-09,Gas station,-70,Transport\n2026-05-12,Online shopping,-220,Shopping\n2026-05-16,Health insurance,-180,Insurance\n2026-05-20,Coffee shop,-18,Food & Dining\n2026-05-22,Internet,-60,Utilities\n2026-05-26,Movie tickets,-40,Entertainment\n2026-05-28,Train ticket,-52,Transport\n2026-05-30,Phone bill,-55,Utilities`;
    processStatement('sample.csv', sampleData);
}

async function parsePdfStatement(arrayBuffer) {
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    let allText = '';

    for (let pageIndex = 1; pageIndex <= pdf.numPages; pageIndex += 1) {
        const page = await pdf.getPage(pageIndex);
        const textContent = await page.getTextContent();
        allText += extractTextFromPdfContent(textContent) + '\n';
    }

    const records = parsePdfText(allText);
    if (!records.length) {
        throw new Error('No valid records parsed from PDF');
    }

    return records;
}

function extractTextFromPdfContent(textContent) {
    const lines = new Map();

    textContent.items.forEach(item => {
        const transform = item.transform || [];
        const y = transform[5] ?? 0;
        const key = Math.round(y * 10) / 10;
        const text = item.str || '';
        const existing = lines.get(key) || [];
        existing.push(text);
        lines.set(key, existing);
    });

    return [...lines.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([, parts]) => parts.join(' ').replace(/\s+/g, ' ').trim())
        .join('\n');
}

function parsePdfText(text) {
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const records = [];
    const dateRegex = /(\d{4}[-/]\d{2}[-/]\d{2}|\d{2}[-/]\d{2}[-/]\d{4})/;
    const amountRegex = /-?\$?\d{1,3}(?:[\d,]*)(?:\.\d{2})?/g;

    lines.forEach(line => {
        const dateMatch = line.match(dateRegex);
        if (!dateMatch) return;

        const amountMatches = [...line.matchAll(amountRegex)].map(match => match[0]);
        if (!amountMatches.length) return;

        const rawAmount = amountMatches[amountMatches.length - 1];
        const amount = parseFloat(rawAmount.replace(/[$,]/g, ''));
        if (Number.isNaN(amount)) return;

        const description = line
            .replace(dateRegex, '')
            .replace(rawAmount, '')
            .replace(/[-–—]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        records.push({
            Date: dateMatch[0],
            Description: description || 'Statement item',
            Amount: amount,
            Category: ''
        });
    });

    return records;
}

function processStatement(filename, text) {
    let records = [];
    try {
        if (Array.isArray(text)) {
            records = text;
        } else if (filename.toLowerCase().endsWith('.json')) {
            records = JSON.parse(text);
        } else {
            records = parseCSV(text);
        }
    } catch (error) {
        displayError('Could not parse the statement. Please upload valid CSV, JSON, or PDF.');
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
