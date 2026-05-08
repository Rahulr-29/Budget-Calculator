# Budget Calculator

A simple browser-based budget calculator for uploading monthly statements and getting spending insights.

## How to use

1. Open `index.html` in your browser.
2. Upload a CSV, JSON, or PDF statement.
   - Required fields: `Date`, `Description`, `Amount`
   - Optional field: `Category`
3. View the spending summary, category chart, and high expenditure insights.

## Sample statement format

CSV example:

```csv
Date,Description,Amount,Category
2026-05-01,Monthly rent,-1600,Housing
2026-05-03,Supermarket,-320,Groceries
```

## Notes

- Amount values should use negative numbers for expenses and positive numbers for income/credits.
- If the category is missing, the app guesses one from the description.
