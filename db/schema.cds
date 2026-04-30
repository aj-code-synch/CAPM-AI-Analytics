namespace nw_proj;

entity Customers {
  key CustomerID   : String(5);
      CompanyName  : String(40);
      ContactName  : String(30);
      City         : String(15);
      Region       : String(15);
      PostalCode   : String(10);
      Country      : String(15);
      Latitude     : Double;
      Longitude    : Double;
      OrderCount   : Integer;
      TotalRevenue : Double;
}

entity Suppliers {
  key SupplierID  : Integer;
      CompanyName : String(40);
      City        : String(15);
      Region      : String(15);
      PostalCode  : String(10);
      Country     : String(15);
      Latitude    : Double;
      Longitude   : Double;
}
