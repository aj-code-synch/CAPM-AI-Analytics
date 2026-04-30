# Northwind Customer & Supplier Map

An interactive map application built with SAP CAP (Node.js) that visualises Northwind customers and suppliers on a world map, enriched with order statistics.

## What it does

- Fetches all **91 customers** and **29 suppliers** from the public [Northwind OData V4 service](https://services.odata.org/V4/Northwind/Northwind.svc/)
- Fetches **~830 orders** and **~2,155 order detail lines** to compute per-customer order counts and revenue
- Geocodes each unique postal-code/country combination via [Nominatim](https://nominatim.openstreetmap.org/) (1 req/sec, free, no API key)
- Persists everything in a local **SQLite** database (`db.sqlite`) so geocoding only runs once
- Exposes a **CAP OData service** and renders a **Leaflet.js map**

## Map features

| Feature | Detail |
|---|---|
| Blue circles | Customer locations — radius scales with customer count per postal code |
| Green circles | Supplier locations — fixed size |
| Popups | Click any circle to see city, country, customer/supplier count, orders, and revenue |
| Customer panel | Floating panel (top-left) listing all 91 customers |
| Sort | Click column headers to sort by Company Name, Country, Orders, or Revenue |
| Filter | Search box filters by company name or country |
| Row click | Clicking a table row flies the map to that location and opens its popup |
| Legend | Bottom-right corner shows the colour key |

## Project structure

| File / Folder | Purpose |
|---|---|
| `db/schema.cds` | `Customers` and `Suppliers` entities with lat/lng, order stats |
| `srv/customer-service.cds` | `CustomerService` — projections + virtual aggregation entities |
| `srv/customer-service.js` | Northwind fetch (paginated), Nominatim geocoding, order stats, seed guards |
| `app/map/index.html` | Leaflet map UI with floating customer panel |
| `db.sqlite` | Persistent SQLite database (created by `npx cds deploy`) |

## Setup & run

```bash
# 1. Install dependencies (once)
npm install

# 2. Create SQLite tables (once, or after schema changes)
npx cds deploy

# 3. Start the server
npm start
```

Then open: **http://localhost:4004/map/index.html**

On first load the server fetches and geocodes all data automatically. Subsequent loads are instant (data is cached in SQLite).

> Geocoding ~60 unique locations takes roughly 60 seconds on first run (Nominatim rate limit: 1 req/sec).

## API endpoints

| URL | Description |
|---|---|
| `http://localhost:4004/map/index.html` | Map UI |
| `http://localhost:4004/customers/Customers` | All customers (OData) |
| `http://localhost:4004/customers/CustomerLocations` | Customers grouped by postal code with order totals |
| `http://localhost:4004/customers/Suppliers` | All suppliers (OData) |
| `http://localhost:4004/customers/SupplierLocations` | Suppliers grouped by postal code |

## Tech stack

- [SAP CAP](https://cap.cloud.sap) (Node.js) — OData service + SQLite persistence
- [Leaflet.js](https://leafletjs.com/) — interactive map
- [Nominatim / OpenStreetMap](https://nominatim.openstreetmap.org/) — free geocoding
- [Northwind OData V4](https://services.odata.org/V4/Northwind/Northwind.svc/) — sample data source
