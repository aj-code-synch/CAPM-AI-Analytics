using nw_proj from '../db/schema';

service CustomerService @(path: '/customers') {

  @readonly
  entity Customers as projection on nw_proj.Customers;

  @readonly
  @cds.persistence.skip
  entity CustomerLocations {
    key PostalCode    : String(10);
    key Country       : String(15);
        City          : String(15);
        CustomerCount : Integer;
        TotalOrders   : Integer;
        TotalRevenue  : Double;
        Latitude      : Double;
        Longitude     : Double;
  }

  @readonly
  entity Suppliers as projection on nw_proj.Suppliers;

  @readonly
  @cds.persistence.skip
  entity SupplierLocations {
    key PostalCode    : String(10);
    key Country       : String(15);
        City          : String(15);
        SupplierCount : Integer;
        CompanyNames  : String(500);
        Latitude      : Double;
        Longitude     : Double;
  }
}
