const cds = require('@sap/cds')
const LOG = cds.log('customer-service')
const sleep = ms => new Promise(r => setTimeout(r, ms))

const NORTHWIND_BASE    = 'https://services.odata.org/V4/Northwind/Northwind.svc/'
const NORTHWIND_URL     = NORTHWIND_BASE + 'Customers?$format=json'
const SUPPLIERS_URL     = NORTHWIND_BASE + 'Suppliers?$format=json'
const ORDERS_URL        = NORTHWIND_BASE + 'Orders?$format=json'
const ORDER_DETAILS_URL = NORTHWIND_BASE + 'Order_Details?$format=json'
const NOMINATIM_URL     = 'https://nominatim.openstreetmap.org/search'

let seeded = false
let seededSuppliers = false
let seededOrders = false

module.exports = async function (srv) {

  srv.before('READ', 'CustomerLocations', async () => {
    if (!seeded) {
      const [{ n }] = await cds.run('SELECT count(*) as n FROM nw_proj_Customers')
      if (n === 0) await fetchAndSeed()
      seeded = true
    }
    if (!seededOrders) {
      const [{ n }] = await cds.run('SELECT count(*) as n FROM nw_proj_Customers WHERE OrderCount IS NOT NULL')
      if (n === 0) await fetchAndSeedOrders()
      seededOrders = true
    }
  })

  srv.on('READ', 'CustomerLocations', async () => {
    return cds.run(`
      SELECT PostalCode, Country, City,
             count(*)           AS CustomerCount,
             SUM(OrderCount)    AS TotalOrders,
             SUM(TotalRevenue)  AS TotalRevenue,
             AVG(Latitude)      AS Latitude,
             AVG(Longitude)     AS Longitude
      FROM   nw_proj_Customers
      WHERE  Latitude IS NOT NULL AND Longitude IS NOT NULL
      GROUP  BY PostalCode, Country
    `)
  })

  srv.before('READ', 'SupplierLocations', async () => {
    if (seededSuppliers) return
    const [{ n }] = await cds.run('SELECT count(*) as n FROM nw_proj_Suppliers')
    if (n > 0) { seededSuppliers = true; return }
    await fetchAndSeedSuppliers()
    seededSuppliers = true
  })

  srv.on('READ', 'SupplierLocations', async () => {
    return cds.run(`
      SELECT PostalCode, Country, City,
             count(*)                                   AS SupplierCount,
             group_concat(CompanyName, ', ')            AS CompanyNames,
             AVG(Latitude)                              AS Latitude,
             AVG(Longitude)                             AS Longitude
      FROM   nw_proj_Suppliers
      WHERE  Latitude IS NOT NULL AND Longitude IS NOT NULL
      GROUP  BY PostalCode, Country
    `)
  })
}

async function fetchAndSeed () {
  LOG.info('Fetching customers from Northwind...')
  const customers = []
  let url = NORTHWIND_URL
  while (url) {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Northwind fetch failed: ${res.status}`)
    const body = await res.json()
    customers.push(...body.value)
    const next = body['@odata.nextLink']
    url = next ? new URL(next, NORTHWIND_BASE).toString() : null
  }
  LOG.info(`Fetched ${customers.length} customers total.`)

  const unique = new Map()
  for (const c of customers) {
    const key = `${c.PostalCode}|${c.Country}`
    if (!unique.has(key)) unique.set(key, { city: c.City, country: c.Country })
  }

  const coords = await geocodeLocations(unique)

  const entries = customers.map(c => {
    const coord = coords.get(`${c.PostalCode}|${c.Country}`)
    return {
      CustomerID:  c.CustomerID,
      CompanyName: c.CompanyName,
      ContactName: c.ContactName,
      City:        c.City,
      Region:      c.Region      ?? null,
      PostalCode:  c.PostalCode  ?? null,
      Country:     c.Country,
      Latitude:    coord?.lat    ?? null,
      Longitude:   coord?.lng    ?? null,
    }
  })

  const { Customers } = cds.entities('nw_proj')
  await cds.run(UPSERT.into(Customers).entries(entries))
  LOG.info(`Seeded ${entries.length} customers, geocoded ${coords.size}/${unique.size} locations.`)
}

async function fetchAndSeedSuppliers () {
  LOG.info('Fetching suppliers from Northwind...')
  const res = await fetch(SUPPLIERS_URL)
  if (!res.ok) throw new Error(`Northwind suppliers fetch failed: ${res.status}`)
  const body = await res.json()
  const suppliers = body.value
  LOG.info(`Fetched ${suppliers.length} suppliers total.`)

  const unique = new Map()
  for (const s of suppliers) {
    const key = `${s.PostalCode}|${s.Country}`
    if (!unique.has(key)) unique.set(key, { city: s.City, country: s.Country })
  }

  const coords = await geocodeLocations(unique)

  const entries = suppliers.map(s => {
    const coord = coords.get(`${s.PostalCode}|${s.Country}`)
    return {
      SupplierID:  s.SupplierID,
      CompanyName: s.CompanyName,
      City:        s.City,
      Region:      s.Region     ?? null,
      PostalCode:  s.PostalCode ?? null,
      Country:     s.Country,
      Latitude:    coord?.lat   ?? null,
      Longitude:   coord?.lng   ?? null,
    }
  })

  const { Suppliers } = cds.entities('nw_proj')
  await cds.run(UPSERT.into(Suppliers).entries(entries))
  LOG.info(`Seeded ${entries.length} suppliers, geocoded ${coords.size}/${unique.size} locations.`)
}

async function fetchAndSeedOrders () {
  LOG.info('Fetching orders from Northwind...')

  // Paginated fetch helper
  async function fetchAll (startUrl) {
    const records = []
    let url = startUrl
    while (url) {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`Northwind fetch failed: ${res.status} ${url}`)
      const body = await res.json()
      records.push(...body.value)
      const next = body['@odata.nextLink']
      url = next ? new URL(next, NORTHWIND_BASE).toString() : null
    }
    return records
  }

  const [orders, details] = await Promise.all([
    fetchAll(ORDERS_URL),
    fetchAll(ORDER_DETAILS_URL)
  ])
  LOG.info(`Fetched ${orders.length} orders, ${details.length} order detail lines.`)

  // Map OrderID → CustomerID
  const orderToCustomer = new Map()
  for (const o of orders) orderToCustomer.set(o.OrderID, o.CustomerID)

  // Accumulate per-customer stats
  const stats = new Map() // CustomerID → { orderIds: Set, revenue: number }
  for (const d of details) {
    const custId = orderToCustomer.get(d.OrderID)
    if (!custId) continue
    if (!stats.has(custId)) stats.set(custId, { orderIds: new Set(), revenue: 0 })
    const s = stats.get(custId)
    s.orderIds.add(d.OrderID)
    s.revenue += d.UnitPrice * d.Quantity * (1 - d.Discount)
  }

  // Bulk update customers
  for (const [custId, { orderIds, revenue }] of stats) {
    await cds.run(
      `UPDATE nw_proj_Customers SET OrderCount=?, TotalRevenue=? WHERE CustomerID=?`,
      [orderIds.size, Math.round(revenue * 100) / 100, custId]
    )
  }
  LOG.info(`Updated order stats for ${stats.size} customers.`)
}

async function geocodeLocations (unique) {
  const coords = new Map()
  let first = true
  for (const [key, { city, country }] of unique) {
    if (!first) await sleep(1000)
    first = false
    try {
      const url = `${NOMINATIM_URL}?city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}&format=json&limit=1`
      const r = await fetch(url, { headers: { 'User-Agent': 'nw_proj/1.0' } })
      const data = await r.json()
      if (data.length > 0) {
        coords.set(key, { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) })
      }
    } catch (e) {
      LOG.warn(`Geocoding failed for ${key}: ${e.message}`)
    }
  }
  return coords
}
